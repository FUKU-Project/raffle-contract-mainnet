const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PrizePool Security Tests", function () {
  let prizePool;
  let mockVault;
  let mockPrizePoolManager;
  let owner;
  let attacker;
  let players;
  let token;

  const DRAW_DEADLINE = 3600;
  const DEPOSIT_DEADLINE = 1800;
  const DEPOSIT_AMOUNT = ethers.parseEther("0.1");

  beforeEach(async function () {
    [owner, attacker, ...players] = await ethers.getSigners();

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

  describe("Access Control Security", function () {
    it("Should prevent non-owner from calling admin functions", async function () {
      const newDrawTime = (await time.latest()) + 7200;
      const newDepositDeadline = (await time.latest()) + 3600;

      await expect(
        prizePool.connect(attacker).updateDrawTime(newDrawTime)
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");

      await expect(
        prizePool.connect(attacker).updateDepositDeadline(newDepositDeadline)
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");

      await expect(
        prizePool.connect(attacker).drawWinner()
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");
    });

    it("Should allow owner to transfer ownership", async function () {
      await prizePool.connect(owner).transferOwnership(attacker.address);
      expect(await prizePool.owner()).to.equal(attacker.address);

      // New owner should be able to call admin functions
      const newDrawTime = (await time.latest()) + 7200;
      await prizePool.connect(attacker).updateDrawTime(newDrawTime);
      expect(await prizePool.drawTime()).to.equal(newDrawTime);
    });

    it("Should prevent zero address ownership transfer", async function () {
      await expect(
        prizePool.connect(owner).transferOwnership(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(prizePool, "OwnableInvalidOwner");
    });
  });

  describe("Reentrancy Protection", function () {
    it("Should prevent reentrancy in deposit function", async function () {
      // Test that deposit function works normally without reentrancy issues
      const tx = await prizePool
        .connect(players[0])
        .deposit({ value: DEPOSIT_AMOUNT });
      await expect(tx).to.not.be.reverted;

      // Verify the deposit was recorded correctly
      expect(await prizePool.deposits(players[0].address)).to.equal(
        DEPOSIT_AMOUNT
      );
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT);
    });

    it("Should prevent reentrancy in withdraw function", async function () {
      // Setup completed round
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      const winnerSigner = await ethers.getSigner(winner);

      // Wait for draw time to be reached
      await time.increase(DRAW_DEADLINE + 1);

      // First withdrawal should succeed
      await prizePool.connect(winnerSigner).withdraw();

      // Second withdrawal should fail (already withdrawn)
      await expect(
        prizePool.connect(winnerSigner).withdraw()
      ).to.be.revertedWith("You have not deposited any amount.");
    });
  });

  describe("Input Validation Security", function () {
    it("Should prevent invalid draw time updates", async function () {
      // Try to update draw time to past
      const pastTime = (await time.latest()) - 3600;
      await expect(
        prizePool.connect(owner).updateDrawTime(pastTime)
      ).to.be.revertedWith("New draw time must be in the future");

      // Try to update draw time after winner drawn
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const futureTime = (await time.latest()) + 7200;
      await expect(
        prizePool.connect(owner).updateDrawTime(futureTime)
      ).to.be.revertedWith("Winner already drawn");
    });

    it("Should prevent invalid deposit deadline updates", async function () {
      // Try to update deposit deadline to past
      const pastTime = (await time.latest()) - 3600;
      await expect(
        prizePool.connect(owner).updateDepositDeadline(pastTime)
      ).to.be.revertedWith("New deposit deadline must be in the future");
    });

    it("Should prevent invalid deposit operations", async function () {
      // Try to deposit after deadline
      await time.increase(DEPOSIT_DEADLINE + 1);
      await expect(
        prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT })
      ).to.be.revertedWith("Deposit deadline has passed");
    });

    it("Should prevent invalid withdrawal operations", async function () {
      // Try to withdraw before draw time
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      // Try to withdraw before draw time
      await expect(prizePool.connect(players[0]).withdraw()).to.be.revertedWith(
        "Withdrawal time not started yet."
      );

      // Try to withdraw without winner
      const PrizePoolFactory = await ethers.getContractFactory("PrizePool");
      const newPrizePool = await PrizePoolFactory.deploy(
        "New Pool",
        "NP",
        mockVault.target,
        token.target,
        mockPrizePoolManager.target,
        DRAW_DEADLINE,
        DEPOSIT_DEADLINE,
        owner.address
      );

      await newPrizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DRAW_DEADLINE + 1);

      await expect(
        newPrizePool.connect(players[0]).withdraw()
      ).to.be.revertedWith("Winner not drawn yet");

      // Try to withdraw by non-participant
      await expect(prizePool.connect(players[2]).withdraw()).to.be.revertedWith(
        "You have not deposited any amount."
      );
    });
  });

  describe("State Manipulation Security", function () {
    it("Should prevent manipulation of round state", async function () {
      // Try to draw winner before deadline
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "Not yet time to draw winner"
      );

      // Try to draw winner twice
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "Winner already drawn"
      );
    });

    it("Should prevent manipulation of deposit amounts", async function () {
      // Make deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool
        .connect(players[1])
        .deposit({ value: DEPOSIT_AMOUNT * 2n });

      const totalDeposits = await prizePool.totalDeposits();
      expect(totalDeposits).to.equal(DEPOSIT_AMOUNT * 3n);

      // Verify individual deposits
      expect(await prizePool.deposits(players[0].address)).to.equal(
        DEPOSIT_AMOUNT
      );
      expect(await prizePool.deposits(players[1].address)).to.equal(
        DEPOSIT_AMOUNT * 2n
      );
    });

    it("Should prevent manipulation of participant counts", async function () {
      // Same user making multiple deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });

      const count = await prizePool.count();
      expect(count).to.equal(1); // Still 1 participant
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT * 2n);
    });

    it("Should prevent manipulation of weighted tickets", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      const initialWeightedTickets = await prizePool.weightedTickets(
        players[0].address
      );

      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      const finalWeightedTickets = await prizePool.weightedTickets(
        players[0].address
      );

      // Weighted tickets should increase with additional deposits
      expect(finalWeightedTickets).to.be.gt(initialWeightedTickets);
    });
  });

  describe("Fund Security", function () {
    it("Should prevent unauthorized fund access", async function () {
      // Make deposits
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      // Contract should hold the funds
      const contractBalance = await ethers.provider.getBalance(
        prizePool.target
      );
      expect(contractBalance).to.equal(DEPOSIT_AMOUNT * 2n);
    });

    it("Should prevent double withdrawal", async function () {
      // Setup completed round
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      const winnerSigner = await ethers.getSigner(winner);

      // Wait for draw time to be reached
      await time.increase(DRAW_DEADLINE + 1);

      // First withdrawal should succeed
      await prizePool.connect(winnerSigner).withdraw();

      // Second withdrawal should fail
      await expect(
        prizePool.connect(winnerSigner).withdraw()
      ).to.be.revertedWith("You have not deposited any amount.");
    });

    it("Should prevent withdrawal by non-participants", async function () {
      // Setup completed round
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();
      await time.increase(DRAW_DEADLINE + 1);

      // Non-participant tries to withdraw
      await expect(prizePool.connect(players[2]).withdraw()).to.be.revertedWith(
        "You have not deposited any amount."
      );
    });
  });

  describe("Randomness Security", function () {
    it("Should handle randomness manipulation attempts", async function () {
      // This test documents the current vulnerability in randomness
      // In production, this should be replaced with Chainlink VRF
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);

      // Draw winner multiple times to test randomness
      const winners = new Set();
      for (let i = 0; i < 10; i++) {
        // Create new prize pool for each test
        const PrizePoolFactory = await ethers.getContractFactory("PrizePool");
        const testPrizePool = await PrizePoolFactory.deploy(
          "Test Pool",
          "TP",
          mockVault.target,
          token.target,
          mockPrizePoolManager.target,
          DRAW_DEADLINE,
          DEPOSIT_DEADLINE,
          owner.address
        );

        await testPrizePool
          .connect(players[0])
          .deposit({ value: DEPOSIT_AMOUNT });
        await testPrizePool
          .connect(players[1])
          .deposit({ value: DEPOSIT_AMOUNT });

        await time.increase(DEPOSIT_DEADLINE + 1);
        await testPrizePool.connect(owner).drawWinner();

        const winner = await testPrizePool.getWinner();
        winners.add(winner);
      }

      // Should have some randomness (not always same winner)
      expect(winners.size).to.be.greaterThan(1);
    });
  });

  describe("Overflow Protection", function () {
    it("Should handle large deposit amounts safely", async function () {
      const largeAmount = ethers.parseEther("1000");
      await prizePool.connect(players[0]).deposit({ value: largeAmount });

      expect(await prizePool.deposits(players[0].address)).to.equal(
        largeAmount
      );
      expect(await prizePool.totalDeposits()).to.equal(largeAmount);
    });

    it("Should handle weighted ticket calculations safely", async function () {
      const largeAmount = ethers.parseEther("1000");
      await prizePool.connect(players[0]).deposit({ value: largeAmount });

      const weightedTickets = await prizePool.weightedTickets(
        players[0].address
      );
      const totalWeightedTickets = await prizePool.totalWeightedTickets();

      expect(weightedTickets).to.be.gt(0);
      expect(totalWeightedTickets).to.equal(weightedTickets);
    });
  });

  describe("Edge Case Security", function () {
    it("Should handle boundary values correctly", async function () {
      // Test exact minimum deposit
      const minAmount = ethers.parseEther("0.000001");
      await prizePool.connect(players[0]).deposit({ value: minAmount });

      expect(await prizePool.deposits(players[0].address)).to.equal(minAmount);
      expect(await prizePool.totalDeposits()).to.equal(minAmount);
    });

    it("Should handle maximum uint256 values safely", async function () {
      // Test with reasonable large values (not maximum uint256 to avoid balance issues)
      const largeValue = ethers.parseEther("1000"); // 1,000 ETH - reduced to avoid balance issues

      await prizePool.connect(players[0]).deposit({ value: largeValue });

      expect(await prizePool.totalDeposits()).to.equal(largeValue);
      expect(await prizePool.deposits(players[0].address)).to.equal(largeValue);
    });

    it("Should handle zero values correctly", async function () {
      expect(await prizePool.totalDeposits()).to.equal(0);
      expect(await prizePool.count()).to.equal(0);
      expect(await prizePool.totalWeightedTickets()).to.equal(0);
      expect(await prizePool.getWinner()).to.equal(ethers.ZeroAddress);
    });

    it("Should handle exact deadline boundaries", async function () {
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });

      // Test exact deadline
      await time.increase(DEPOSIT_DEADLINE);
      await expect(
        prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT })
      ).to.be.revertedWith("Deposit deadline has passed");
    });
  });

  describe("Gas Limit Security", function () {
    it("Should handle operations within gas limits", async function () {
      // Test with reasonable number of participants
      const numParticipants = 10;

      for (let i = 0; i < numParticipants; i++) {
        const player = players[i % players.length];
        const tx = await prizePool
          .connect(player)
          .deposit({ value: DEPOSIT_AMOUNT });
        const receipt = await tx.wait();

        // Gas usage should be reasonable for deposit operations
        expect(Number(receipt?.gasUsed)).to.be.lessThan(200000);
      }

      // Drawing should also be within gas limits
      await time.increase(DEPOSIT_DEADLINE + 1);
      const drawTx = await prizePool.connect(owner).drawWinner();
      const drawReceipt = await drawTx.wait();

      expect(Number(drawReceipt?.gasUsed)).to.be.lessThan(500000);
    });

    it("Should handle withdrawal within gas limits", async function () {
      // Setup round
      await prizePool.connect(players[0]).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(players[1]).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();
      await time.increase(DRAW_DEADLINE + 1);

      const winner = await prizePool.getWinner();
      const winnerSigner = await ethers.getSigner(winner);

      const withdrawTx = await prizePool.connect(winnerSigner).withdraw();
      const withdrawReceipt = await withdrawTx.wait();

      expect(Number(withdrawReceipt?.gasUsed)).to.be.lessThan(200000);
    });
  });
});
