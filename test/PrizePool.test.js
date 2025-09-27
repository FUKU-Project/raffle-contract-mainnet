const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PrizePool Contract", function () {
  let prizePool;
  let mockVault;
  let mockPrizePoolManager;
  let owner;
  let player1;
  let player2;
  let player3;
  let token;

  const DRAW_DEADLINE = 3600; // 1 hour
  const DEPOSIT_DEADLINE = 1800; // 30 minutes
  const DEPOSIT_AMOUNT = ethers.parseEther("0.1");

  beforeEach(async () => {
    [owner, player1, player2, player3] = await ethers.getSigners();

    // Deploy mock vault
    const MockVaultFactory = await ethers.getContractFactory("MockVault");
    mockVault = await MockVaultFactory.deploy();

    // Deploy mock prize pool manager
    const MockPrizePoolManagerFactory = await ethers.getContractFactory(
      "MockPrizePoolManager"
    );
    mockPrizePoolManager = await MockPrizePoolManagerFactory.deploy();

    // Deploy mock ERC20 token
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

  describe("Deployment", function () {
    it("Should deploy with correct initial parameters", async function () {
      expect(await prizePool.owner()).to.equal(owner.address);
      expect(await prizePool.yieldProtocolAddress()).to.equal(mockVault.target);
      expect(await prizePool.token()).to.equal(token.target);
      expect(await prizePool.prizePoolManager()).to.equal(
        mockPrizePoolManager.target
      );
      expect(await prizePool.winner()).to.equal(ethers.ZeroAddress);
      expect(await prizePool.count()).to.equal(0);
      expect(await prizePool.totalDeposits()).to.equal(0);
      expect(await prizePool.totalInterest()).to.equal(0);
    });

    it("Should set correct draw and deposit deadlines", async function () {
      const currentTime = await time.latest();
      const drawTime = await prizePool.drawTime();
      const depositDeadline = await prizePool.depositDeadline();

      expect(drawTime).to.be.closeTo(currentTime + DRAW_DEADLINE, 10);
      expect(depositDeadline).to.be.closeTo(currentTime + DEPOSIT_DEADLINE, 10);
    });

    it("Should initialize vault API correctly", async function () {
      const vaultAPI = await prizePool.v();
      expect(vaultAPI).to.equal(mockVault.target);
    });
  });

  describe("Deposits", function () {
    it("Should allow valid deposits", async function () {
      await expect(
        prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT })
      )
        .to.emit(prizePool, "Deposited")
        .withArgs(player1.address, DEPOSIT_AMOUNT);

      expect(await prizePool.deposits(player1.address)).to.equal(
        DEPOSIT_AMOUNT
      );
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT);
      expect(await prizePool.count()).to.equal(1);
    });

    it("Should reject deposits after deadline", async function () {
      await time.increase(DEPOSIT_DEADLINE + 1);

      await expect(
        prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT })
      ).to.be.revertedWith("Deposit deadline has passed");
    });

    it("Should handle multiple deposits from same user", async function () {
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });

      expect(await prizePool.deposits(player1.address)).to.equal(
        DEPOSIT_AMOUNT * 2n
      );
      expect(await prizePool.totalDeposits()).to.equal(DEPOSIT_AMOUNT * 2n);
      expect(await prizePool.count()).to.equal(1); // Same user, same participant count
    });

    it("Should calculate weighted tickets correctly", async function () {
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });

      const weightedTickets = await prizePool.weightedTickets(player1.address);
      const totalWeightedTickets = await prizePool.totalWeightedTickets();

      expect(weightedTickets).to.be.gt(0);
      expect(totalWeightedTickets).to.equal(weightedTickets);
    });

    it("Should update weighted tickets on additional deposits", async function () {
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      const initialWeightedTickets = await prizePool.weightedTickets(
        player1.address
      );

      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      const finalWeightedTickets = await prizePool.weightedTickets(
        player1.address
      );

      expect(finalWeightedTickets).to.be.gt(initialWeightedTickets);
    });
  });

  describe("Winner Drawing", function () {
    beforeEach(async function () {
      // Set up participants
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(player2).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(player3).deposit({ value: DEPOSIT_AMOUNT });
    });

    it("Should allow owner to draw winner after deadline", async function () {
      await time.increase(DEPOSIT_DEADLINE + 1);

      await expect(prizePool.connect(owner).drawWinner()).to.emit(
        prizePool,
        "WinnerDrawn"
      );

      const winner = await prizePool.getWinner();
      expect(winner).to.be.oneOf([
        player1.address,
        player2.address,
        player3.address,
      ]);
    });

    it("Should reject drawing before deadline", async function () {
      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "Not yet time to draw winner"
      );
    });

    it("Should reject drawing by non-owner", async function () {
      await time.increase(DEPOSIT_DEADLINE + 1);

      await expect(
        prizePool.connect(player1).drawWinner()
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");
    });

    it("Should reject double drawing", async function () {
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      await expect(prizePool.connect(owner).drawWinner()).to.be.revertedWith(
        "Winner already drawn"
      );
    });

    it("Should reject drawing with no participants", async function () {
      // Create new prize pool with no deposits
      const PrizePoolFactory = await ethers.getContractFactory("PrizePool");
      const emptyPrizePool = await PrizePoolFactory.deploy(
        "Empty Pool",
        "EP",
        mockVault.target,
        token.target,
        mockPrizePoolManager.target,
        DRAW_DEADLINE,
        DEPOSIT_DEADLINE,
        owner.address
      );

      await time.increase(DEPOSIT_DEADLINE + 1);

      await expect(
        emptyPrizePool.connect(owner).drawWinner()
      ).to.be.revertedWith("No weighted tickets");
    });
  });

  describe("Withdrawals", function () {
    let winner;
    let loser;

    beforeEach(async function () {
      // Set up completed round
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(player2).deposit({ value: DEPOSIT_AMOUNT });

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winnerAddress = await prizePool.getWinner();
      winner = winnerAddress === player1.address ? player1 : player2;
      loser = winnerAddress === player1.address ? player2 : player1;
    });

    it("Should allow winner to withdraw with interest", async function () {
      const balanceBefore = await ethers.provider.getBalance(winner.address);

      // Wait for draw time to be reached
      await time.increase(DRAW_DEADLINE + 1);

      await expect(prizePool.connect(winner).withdraw()).to.emit(
        prizePool,
        "Claimed"
      );

      const balanceAfter = await ethers.provider.getBalance(winner.address);
      expect(balanceAfter).to.be.gt(balanceBefore);
    });

    it("Should allow loser to withdraw without interest", async function () {
      const balanceBefore = await ethers.provider.getBalance(loser.address);

      // Wait for draw time to be reached
      await time.increase(DRAW_DEADLINE + 1);

      await expect(prizePool.connect(loser).withdraw()).to.emit(
        prizePool,
        "Claimed"
      );

      const balanceAfter = await ethers.provider.getBalance(loser.address);
      expect(balanceAfter).to.be.gt(balanceBefore);
    });

    it("Should reject withdrawal before draw time", async function () {
      // Create new prize pool and try to withdraw before draw time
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

      await newPrizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DEPOSIT_DEADLINE + 1);
      await newPrizePool.connect(owner).drawWinner();

      // Try to withdraw before draw time
      await expect(newPrizePool.connect(player1).withdraw()).to.be.revertedWith(
        "Withdrawal time not started yet."
      );
    });

    it("Should reject withdrawal without winner", async function () {
      // Create new prize pool without drawing winner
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

      await newPrizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DRAW_DEADLINE + 1);

      await expect(newPrizePool.connect(player1).withdraw()).to.be.revertedWith(
        "Winner not drawn yet"
      );
    });

    it("Should reject withdrawal by non-participant", async function () {
      await time.increase(DRAW_DEADLINE + 1);

      await expect(prizePool.connect(player3).withdraw()).to.be.revertedWith(
        "You have not deposited any amount."
      );
    });

    it("Should reject double withdrawal", async function () {
      await time.increase(DRAW_DEADLINE + 1);
      await prizePool.connect(winner).withdraw();

      await expect(prizePool.connect(winner).withdraw()).to.be.revertedWith(
        "You have not deposited any amount."
      );
    });
  });

  describe("Admin Functions", function () {
    it("Should allow owner to update draw time", async function () {
      const newDrawTime = (await time.latest()) + 7200;

      await expect(
        prizePool.connect(owner).updateDrawTime(newDrawTime)
      ).to.emit(prizePool, "DrawTimeUpdated");

      expect(await prizePool.drawTime()).to.equal(newDrawTime);
    });

    it("Should allow owner to update deposit deadline", async function () {
      const newDepositDeadline = (await time.latest()) + 3600;

      await expect(
        prizePool.connect(owner).updateDepositDeadline(newDepositDeadline)
      ).to.emit(prizePool, "DepositDeadlineUpdated");

      expect(await prizePool.depositDeadline()).to.equal(newDepositDeadline);
    });

    it("Should reject admin functions by non-owner", async function () {
      const newDrawTime = (await time.latest()) + 7200;
      const newDepositDeadline = (await time.latest()) + 3600;

      await expect(
        prizePool.connect(player1).updateDrawTime(newDrawTime)
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");

      await expect(
        prizePool.connect(player1).updateDepositDeadline(newDepositDeadline)
      ).to.be.revertedWithCustomError(prizePool, "OwnableUnauthorizedAccount");
    });

    it("Should reject updating draw time after winner drawn", async function () {
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const newDrawTime = (await time.latest()) + 7200;

      await expect(
        prizePool.connect(owner).updateDrawTime(newDrawTime)
      ).to.be.revertedWith("Winner already drawn");
    });

    it("Should reject updating draw time to past", async function () {
      const pastTime = (await time.latest()) - 3600;

      await expect(
        prizePool.connect(owner).updateDrawTime(pastTime)
      ).to.be.revertedWith("New draw time must be in the future");
    });

    it("Should reject updating deposit deadline to past", async function () {
      const pastTime = (await time.latest()) - 3600;

      await expect(
        prizePool.connect(owner).updateDepositDeadline(pastTime)
      ).to.be.revertedWith("New deposit deadline must be in the future");
    });
  });

  describe("View Functions", function () {
    beforeEach(async function () {
      await prizePool.connect(player1).deposit({ value: DEPOSIT_AMOUNT });
      await prizePool.connect(player2).deposit({ value: DEPOSIT_AMOUNT });
    });

    it("Should return correct winner status", async function () {
      expect(await prizePool.isWinner(player1.address)).to.be.false;
      expect(await prizePool.isWinner(player2.address)).to.be.false;

      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      const winner = await prizePool.getWinner();
      expect(await prizePool.isWinner(winner)).to.be.true;
      expect(
        await prizePool.isWinner(
          winner === player1.address ? player2.address : player1.address
        )
      ).to.be.false;
    });

    it("Should return correct win rate", async function () {
      const winRate1 = await prizePool.getWinRate(player1.address);
      const winRate2 = await prizePool.getWinRate(player2.address);

      expect(winRate1).to.be.gt(0);
      expect(winRate2).to.be.gt(0);
      expect(winRate1 + winRate2).to.be.closeTo(1000000, 1000); // Should sum to ~100%
    });

    it("Should return zero win rate for non-participants", async function () {
      const winRate = await prizePool.getWinRate(player3.address);
      expect(winRate).to.equal(0);
    });

    it("Should return zero win rate when no weighted tickets", async function () {
      const PrizePoolFactory = await ethers.getContractFactory("PrizePool");
      const emptyPrizePool = await PrizePoolFactory.deploy(
        "Empty Pool",
        "EP",
        mockVault.target,
        token.target,
        mockPrizePoolManager.target,
        DRAW_DEADLINE,
        DEPOSIT_DEADLINE,
        owner.address
      );

      const winRate = await emptyPrizePool.getWinRate(player1.address);
      expect(winRate).to.equal(0);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle zero deposits correctly", async function () {
      expect(await prizePool.totalDeposits()).to.equal(0);
      expect(await prizePool.count()).to.equal(0);
      expect(await prizePool.totalWeightedTickets()).to.equal(0);
    });

    it("Should handle very small deposits", async function () {
      const smallAmount = ethers.parseEther("0.000001");
      await prizePool.connect(player1).deposit({ value: smallAmount });

      expect(await prizePool.deposits(player1.address)).to.equal(smallAmount);
      expect(await prizePool.totalDeposits()).to.equal(smallAmount);
    });

    it("Should handle large deposits", async function () {
      const largeAmount = ethers.parseEther("1000");
      await prizePool.connect(player1).deposit({ value: largeAmount });

      expect(await prizePool.deposits(player1.address)).to.equal(largeAmount);
      expect(await prizePool.totalDeposits()).to.equal(largeAmount);
    });

    it("Should handle multiple participants correctly", async function () {
      const participants = [player1, player2, player3];

      for (let i = 0; i < participants.length; i++) {
        await prizePool
          .connect(participants[i])
          .deposit({ value: DEPOSIT_AMOUNT });
      }

      expect(await prizePool.count()).to.equal(participants.length);
      expect(await prizePool.totalDeposits()).to.equal(
        DEPOSIT_AMOUNT * BigInt(participants.length)
      );
    });
  });
});
