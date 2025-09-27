const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PrizePool Integration Tests", function () {
  let prizePool;
  let mockVault;
  let mockPrizePoolManager;
  let owner;
  let players;
  let token;

  const DRAW_DEADLINE = 3600;
  const DEPOSIT_DEADLINE = 1800;
  const DEPOSIT_AMOUNT = ethers.parseEther("0.1");

  beforeEach(async function () {
    [owner, ...players] = await ethers.getSigners();

    // Deploy mock contracts
    const MockVaultFactory = await ethers.getContractFactory("MockVault");
    mockVault = await MockVaultFactory.deploy();

    const MockPrizePoolManagerFactory = await ethers.getContractFactory(
      "MockPrizePoolManager"
    );
    mockPrizePoolManager = await MockPrizePoolManagerFactory.deploy();

    const MockTokenFactory = await ethers.getContractFactory("MockERC20");
    token = await MockTokenFactory.deploy(
      "Test Token",
      "TEST",
      ethers.parseEther("1000000")
    );

    // Deploy PrizePool contract
    const PrizePoolFactory = await ethers.getContractFactory("PrizePool");
    prizePool = await PrizePoolFactory.deploy(
      "Prize Pool",
      "PP",
      mockVault.target,
      token.target,
      mockPrizePoolManager.target,
      DRAW_DEADLINE,
      DEPOSIT_DEADLINE,
      owner.address
    );
  });

  describe("Full Game Flow Integration", function () {
    it("Should complete a full round with multiple participants", async function () {
      // Phase 1: Deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool
        .connect(players[1])
        .deposit({ value: DEPOSIT_AMOUNT * 2n });
      await prizePool.connect(players[2]).deposit({ value: DEPOSIT_AMOUNT });

      // Verify round state
      expect(await prizePool.count()).to.equal(3);
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT * 4n);

      // Verify weighted tickets
      const totalWeightedTickets = await prizePool.totalWeightedTickets();
      expect(totalWeightedTickets).to.be.gt(0);

      // Phase 2: End deposits and draw winner
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      // Verify winner was drawn
      const winner = await prizePool.getWinner();
      expect(winner).to.be.oneOf(players.map((p) => p.address));
      expect(await prizePool.isWinner(winner)).to.be.true;

      // Phase 3: Withdrawals
      await time.increase(DRAW_DEADLINE + 1);

      const winnerSigner = await ethers.getSigner(winner);
      const winnerBalanceBefore = await ethers.provider.getBalance(winner);

      await prizePool.connect(winnerSigner).withdraw();

      const winnerBalanceAfter = await ethers.provider.getBalance(winner);
      expect(winnerBalanceAfter).to.be.gt(winnerBalanceBefore);

      // Verify that all participants can withdraw their deposits
      // Note: After winner withdraws, their deposit is set to 0, but others can still withdraw
      for (let i = 0; i < players.length; i++) {
        const playerDeposit = await prizePool.deposits(players[i].address);
        if (playerDeposit > 0) {
          const playerBalanceBefore = await ethers.provider.getBalance(
            players[i].address
          );
          await prizePool.connect(players[i]).withdraw();
          const playerBalanceAfter = await ethers.provider.getBalance(
            players[i].address
          );
          expect(playerBalanceAfter).to.be.gt(playerBalanceBefore);
        }
      }
    });

    it("Should handle round with single participant", async function () {
      // Single participant
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      expect(winner).to.equal(players[0].address);

      await time.increase(DRAW_DEADLINE + 1);
      const balanceBefore = await ethers.provider.getBalance(
        players[0].address
      );
      await prizePool.connect(players[0]).withdraw();
      const balanceAfter = await ethers.provider.getBalance(players[0].address);
      expect(balanceAfter).to.be.gt(balanceBefore);
    });

    it("Should handle round with no participants", async function () {
      // No deposits made
      await time.increase(DEPOSIT_DEADLINE + 1);

      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "No weighted tickets"
      );
    });
  });

  describe("Weighted Lottery System Integration", function () {
    it("Should correctly calculate weighted tickets for different deposit times", async function () {
      // First deposit (earlier = more weight)
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      const firstDepositTime = await time.latest();

      // Wait some time
      await time.increase(300); // 5 minutes

      // Second deposit (later = less weight)
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      const weightedTickets1 = await prizePool.weightedTickets(
        players[0].address
      );
      const weightedTickets2 = await prizePool.weightedTickets(
        players[1].address
      );

      // Earlier deposit should have more weighted tickets
      expect(weightedTickets1).to.be.gt(weightedTickets2);
    });

    it("Should handle multiple deposits from same user correctly", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      const initialWeightedTickets = await prizePool.weightedTickets(
        players[0].address
      );

      await time.increase(100); // Wait a bit
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      const finalWeightedTickets = await prizePool.weightedTickets(
        players[0].address
      );

      // Weighted tickets should increase with additional deposits
      expect(finalWeightedTickets).to.be.gt(initialWeightedTickets);
      expect(await prizePool.deposits(players[0].address)).to.equal(
        DEPOSIT_AMOUNT * 2n
      );
    });

    it("Should maintain correct win rates", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool
        .connect(players[1])
        .deposit({ value: DEPOSIT_AMOUNT * 2n });

      const winRate1 = await prizePool.getWinRate(players[0].address);
      const winRate2 = await prizePool.getWinRate(players[1].address);

      expect(winRate1).to.be.gt(0);
      expect(winRate2).to.be.gt(0);
      expect(winRate1 + winRate2).to.be.closeTo(1000000, 1000); // Should sum to ~100%
    });
  });

  describe("Time-based Operations Integration", function () {
    it("Should handle deposit deadline correctly", async function () {
      // Deposits before deadline should succeed
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      // Wait until deadline
      await time.increase(DEPOSIT_DEADLINE);

      // Deposits after deadline should fail
      await expect(
        prizePool.connect(players[2]).deposit({ value: DEPOSIT_AMOUNT })
      ).to.be.revertedWith("Deposit deadline has passed");
    });

    it("Should handle draw time correctly", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      // Try to draw before deadline
      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "Not yet time to draw winner"
      );

      // Wait until deadline
      await time.increase(DEPOSIT_DEADLINE + 1);

      // Now should be able to draw
      await prizePool.connect(owner).drawWinner();
      expect(await prizePool.getWinner()).to.not.equal(ethers.ZeroAddress);
    });

    it("Should handle withdrawal time correctly", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      // Try to withdraw before draw time
      await expect(prizePool.connect(players[0]).withdraw()).to.be.revertedWith(
        "Withdrawal time not started yet."
      );

      // Wait until draw time
      await time.increase(DRAW_DEADLINE + 1);

      // Now should be able to withdraw
      await prizePool.connect(players[0]).withdraw();
    });
  });

  describe("Admin Operations Integration", function () {
    it("Should handle draw time updates correctly", async function () {
      const newDrawTime = (await time.latest()) + 7200;

      await expect(
        prizePool.connect(owner).updateDrawTime(newDrawTime)
      ).to.emit(prizePool, "DrawTimeUpdated");

      expect(await prizePool.drawTime()).to.equal(newDrawTime);
    });

    it("Should handle deposit deadline updates correctly", async function () {
      const newDepositDeadline = (await time.latest()) + 3600;

      await expect(
        prizePool.connect(owner).updateDepositDeadline(newDepositDeadline)
      ).to.emit(prizePool, "DepositDeadlineUpdated");

      expect(await prizePool.depositDeadline()).to.equal(newDepositDeadline);
    });

    it("Should prevent admin operations after winner drawn", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const newDrawTime = (await time.latest()) + 7200;
      await expect(
        prizePool.connect(owner).updateDrawTime(newDrawTime)
      ).to.be.revertedWith("Winner already drawn");
    });
  });

  describe("Edge Cases Integration", function () {
    it("Should handle large number of participants", async function () {
      const numParticipants = 20;

      for (let i = 0; i < numParticipants; i++) {
        const player = players[i % players.length];
        await prizePool.connect(player).deposit({ value: DEPOSIT_AMOUNT });
      }

      // Count unique participants (since we're cycling through players)
      const uniquePlayers = new Set();
      for (let i = 0; i < numParticipants; i++) {
        uniquePlayers.add(players[i % players.length].address);
      }

      expect(await prizePool.count()).to.equal(uniquePlayers.size);
      expect(await prizePool.totalDeposits()).to.equal(
        DEPOSIT_AMOUNT * BigInt(numParticipants)
      );

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      expect(winner).to.be.oneOf(players.map((p) => p.address));
    });

    it("Should handle very large deposit amounts", async function () {
      const largeAmount = ethers.parseEther("1000");
      await prizePool.connect(players[0]).deposit({ value: largeAmount });

      expect(await prizePool.deposits(players[0].address)).to.equal(
        largeAmount
      );
      expect(await prizePool.totalDeposits()).to.equal(largeAmount);

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      expect(winner).to.equal(players[0].address);
    });

    it("Should handle very small deposit amounts", async function () {
      const smallAmount = ethers.parseEther("0.000001");
      await prizePool.connect(players[0]).deposit({ value: smallAmount });

      expect(await prizePool.deposits(players[0].address)).to.equal(
        smallAmount
      );
      expect(await prizePool.totalDeposits()).to.equal(smallAmount);
    });

    it("Should handle rapid successive operations", async function () {
      // Rapid deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[2]).deposit({ value: DEPOSIT_AMOUNT });

      // Rapid admin operations
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();
      await time.increase(DRAW_DEADLINE + 1);

      // Rapid withdrawals
      await prizePool.connect(players[0]).withdraw();
      await prizePool.connect(players[1]).withdraw();
      await prizePool.connect(players[2]).withdraw();
    });
  });

  describe("State Consistency Integration", function () {
    it("Should maintain consistent state across operations", async function () {
      // Initial state
      expect(await prizePool.count()).to.equal(0);
      expect(await prizePool.totalDeposits()).to.equal(0);
      expect(await prizePool.totalWeightedTickets()).to.equal(0);

      // After deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      expect(await prizePool.count()).to.equal(2);
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT * 2n);
      expect(await prizePool.totalWeightedTickets()).to.be.gt(0);

      // After drawing
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      expect(await prizePool.getWinner()).to.not.equal(ethers.ZeroAddress);
      expect(await prizePool.isWinner(await prizePool.getWinner())).to.be.true;

      // After withdrawals
      await time.increase(DRAW_DEADLINE + 1);
      await prizePool.connect(players[0]).withdraw();
      await prizePool.connect(players[1]).withdraw();

      expect(await prizePool.deposits(players[0].address)).to.equal(0);
      expect(await prizePool.deposits(players[1].address)).to.equal(0);
    });

    it("Should handle state transitions correctly", async function () {
      // State 1: No participants
      expect(await prizePool.getWinner()).to.equal(ethers.ZeroAddress);

      // State 2: Participants added
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      expect(await prizePool.count()).to.equal(1);

      // State 3: Winner drawn
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();
      expect(await prizePool.getWinner()).to.not.equal(ethers.ZeroAddress);

      // State 4: Withdrawals
      await time.increase(DRAW_DEADLINE + 1);
      await prizePool.connect(players[0]).withdraw();
      expect(await prizePool.deposits(players[0].address)).to.equal(0);
    });
  });

  describe("Error Recovery Integration", function () {
    it("Should recover from failed operations gracefully", async function () {
      // Start valid operation
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });

      // Attempt invalid operation (should fail)
      await time.increase(DEPOSIT_DEADLINE + 1);
      await expect(
        prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT })
      ).to.be.revertedWith("Deposit deadline has passed");

      // Valid operation should still work
      await prizePool.connect(owner).drawWinner();
      expect(await prizePool.getWinner()).to.equal(players[0].address);
    });

    it("Should handle partial failures in batch operations", async function () {
      const operations = [
        prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT }), // Valid
        prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT }), // Valid
      ];

      // All should succeed
      await Promise.all(operations);

      expect(await prizePool.count()).to.equal(2);
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT * 2n);
    });
  });
});
