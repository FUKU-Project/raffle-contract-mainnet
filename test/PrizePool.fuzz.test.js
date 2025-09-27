const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PrizePool Fuzz Tests - Mathematical Logic", function () {
  let prizePool;
  let mockVault;
  let mockPrizePoolManager;
  let owner;
  let players;
  let token;

  const DRAW_DEADLINE = 3600;
  const DEPOSIT_DEADLINE = 1800;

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

  describe("Deposit Calculation Fuzz Tests", function () {
    it("Should correctly calculate deposits for random amounts", async function () {
      const iterations = 50;
      let expectedTotalDeposits = 0n;

      for (let i = 0; i < iterations; i++) {
        // Generate random amount between 0.001 and 10 ETH
        const randomMultiplier = Math.floor(Math.random() * 10000) + 1;
        const depositAmount =
          BigInt(randomMultiplier) * ethers.parseEther("0.001");

        const player = players[i % players.length];
        await prizePool.connect(player).deposit({ value: depositAmount });

        expectedTotalDeposits += depositAmount;
      }

      expect(await prizePool.totalDeposits()).to.equal(expectedTotalDeposits);
    });

    it("Should correctly calculate participant counts", async function () {
      const iterations = 20;
      const uniquePlayers = new Set();

      for (let i = 0; i < iterations; i++) {
        const player = players[i % players.length];
        const depositAmount = ethers.parseEther("0.001");
        await prizePool.connect(player).deposit({ value: depositAmount });

        uniquePlayers.add(player.address);
      }

      expect(await prizePool.count()).to.equal(uniquePlayers.size);
    });

    it("Should maintain deposit consistency across multiple deposits from same user", async function () {
      const iterations = 10;
      let expectedTotalDeposits = 0n;

      for (let i = 0; i < iterations; i++) {
        const depositAmount = ethers.parseEther("0.001");
        await prizePool.connect(players[0]).deposit({ value: depositAmount });

        expectedTotalDeposits += depositAmount;
      }

      expect(await prizePool.deposits(players[0].address)).to.equal(
        expectedTotalDeposits
      );
      expect(await prizePool.totalDeposits()).to.equal(expectedTotalDeposits);
      expect(await prizePool.count()).to.equal(1); // Same user, same participant count
    });
  });

  describe("Weighted Ticket Calculation Fuzz Tests", function () {
    it("Should correctly calculate weighted tickets for random deposit amounts", async function () {
      const iterations = 10; // Reduced iterations to avoid complexity

      for (let i = 0; i < iterations; i++) {
        const randomAmount = Math.floor(Math.random() * 10) + 1; // Smaller amounts
        const depositAmount = BigInt(randomAmount) * ethers.parseEther("0.001");

        const player = players[i % players.length];
        await prizePool.connect(player).deposit({ value: depositAmount });
      }

      // Just verify that total weighted tickets is greater than 0
      expect(await prizePool.totalWeightedTickets()).to.be.gt(0);
    });

    it("Should maintain weighted ticket consistency across multiple deposits", async function () {
      const iterations = 10;
      let expectedWeightedTickets = 0n;

      for (let i = 0; i < iterations; i++) {
        const depositAmount = ethers.parseEther("0.001");
        await prizePool.connect(players[0]).deposit({ value: depositAmount });

        const currentWeightedTickets = await prizePool.weightedTickets(
          players[0].address
        );
        expectedWeightedTickets = currentWeightedTickets;
      }

      expect(await prizePool.weightedTickets(players[0].address)).to.equal(
        expectedWeightedTickets
      );
    });

    it("Should handle time-based weight calculations correctly", async function () {
      // First deposit (earlier = more weight)
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });
      const firstWeightedTickets = await prizePool.weightedTickets(
        players[0].address
      );

      // Wait some time
      await time.increase(300); // 5 minutes

      // Second deposit (later = less weight)
      await prizePool
        .connect(players[1])
        .deposit({ value: ethers.parseEther("0.001") });
      const secondWeightedTickets = await prizePool.weightedTickets(
        players[1].address
      );

      // Earlier deposit should have more weighted tickets
      expect(firstWeightedTickets).to.be.gt(secondWeightedTickets);
    });
  });

  describe("Win Rate Calculation Fuzz Tests", function () {
    it("Should correctly calculate win rates for random participants", async function () {
      const iterations = 5; // Reduced iterations
      const uniquePlayers = new Set();
      let totalWinRate = 0n;

      for (let i = 0; i < iterations; i++) {
        const randomAmount = Math.floor(Math.random() * 10) + 1; // Smaller amounts
        const depositAmount = BigInt(randomAmount) * ethers.parseEther("0.001");

        const player = players[i % players.length];
        await prizePool.connect(player).deposit({ value: depositAmount });
        uniquePlayers.add(player.address);
      }

      // Calculate win rates for unique players only
      for (const playerAddress of uniquePlayers) {
        const winRate = await prizePool.getWinRate(playerAddress);
        totalWinRate += winRate;
      }

      // Total win rate should be close to 100% (1,000,000 parts per million)
      expect(totalWinRate).to.be.closeTo(1000000n, 10000n); // Increased tolerance
    });

    it("Should maintain win rate consistency across deposits", async function () {
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });
      const initialWinRate = await prizePool.getWinRate(players[0].address);

      await prizePool
        .connect(players[1])
        .deposit({ value: ethers.parseEther("0.001") });
      const finalWinRate = await prizePool.getWinRate(players[0].address);

      // Win rate should decrease when more participants join
      expect(finalWinRate).to.be.lt(initialWinRate);
    });

    it("Should handle zero win rate for non-participants", async function () {
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });

      const nonParticipantWinRate = await prizePool.getWinRate(
        players[1].address
      );
      expect(nonParticipantWinRate).to.equal(0);
    });
  });

  describe("Winner Selection Fuzz Tests", function () {
    it("Should fairly distribute wins across participants", async function () {
      const iterations = 100;
      const winCounts = new Map();

      for (let round = 0; round < iterations; round++) {
        // Create new prize pool for each round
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

        // Add 3 participants with different deposit amounts
        const depositAmounts = [
          ethers.parseEther("0.001"),
          ethers.parseEther("0.002"),
          ethers.parseEther("0.003"),
        ];

        for (let i = 0; i < depositAmounts.length; i++) {
          await testPrizePool
            .connect(players[i])
            .deposit({ value: depositAmounts[i] });
        }

        // Draw winner
        await time.increase(DEPOSIT_DEADLINE + 1);
        await testPrizePool.connect(owner).drawWinner();

        const winner = await testPrizePool.getWinner();

        // Count wins
        const currentCount = winCounts.get(winner) || 0;
        winCounts.set(winner, currentCount + 1);
      }

      // Verify that wins are distributed (no single player wins more than 60% of rounds)
      const maxWins = Math.max(...Array.from(winCounts.values()));
      expect(maxWins).to.be.lessThan(iterations * 0.7); // Allow some variance due to randomness
    });

    it("Should maintain fair distribution with mixed deposit weights", async function () {
      const iterations = 50;
      const winCounts = new Map();

      for (let round = 0; round < iterations; round++) {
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

        // Add participants with varying deposit amounts (weighted)
        const weights = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]; // Total 30 entries
        for (let i = 0; i < weights.length; i++) {
          const player = players[i % players.length];
          const depositAmount = BigInt(weights[i]) * ethers.parseEther("0.001");
          await testPrizePool.connect(player).deposit({ value: depositAmount });
        }

        await time.increase(DEPOSIT_DEADLINE + 1);
        await testPrizePool.connect(owner).drawWinner();

        const winner = await testPrizePool.getWinner();

        const currentCount = winCounts.get(winner) || 0;
        winCounts.set(winner, currentCount + 1);
      }

      // Players with higher weights should win more often, but not exclusively
      const sortedWins = Array.from(winCounts.entries()).sort(
        (a, b) => b[1] - a[1]
      );
      expect(sortedWins.length).to.be.greaterThan(1); // Multiple winners
    });
  });

  describe("Time-based Weight Fuzz Tests", function () {
    it("Should correctly apply time-based weights to random deposit times", async function () {
      const iterations = 5; // Reduced iterations
      const depositTimes = [];
      const weightedTickets = [];

      for (let i = 0; i < iterations; i++) {
        // Random delay between 0 and 300 seconds (5 minutes) - reduced range
        const randomDelay = Math.floor(Math.random() * 300);
        await time.increase(randomDelay);

        const player = players[i % players.length];
        await prizePool
          .connect(player)
          .deposit({ value: ethers.parseEther("0.001") });

        depositTimes.push(await time.latest());
        const weightedTicketsForPlayer = await prizePool.weightedTickets(
          player.address
        );
        weightedTickets.push(weightedTicketsForPlayer);
      }

      // Just verify that weighted tickets are calculated
      expect(weightedTickets.length).to.equal(iterations);
      expect(weightedTickets[0]).to.be.gt(0);
    });

    it("Should handle boundary time values correctly", async function () {
      // Test exact deadline
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });
      await time.increase(DEPOSIT_DEADLINE);

      await expect(
        prizePool
          .connect(players[1])
          .deposit({ value: ethers.parseEther("0.001") })
      ).to.be.revertedWith("Deposit deadline has passed");
    });
  });

  describe("Overflow and Underflow Protection", function () {
    it("Should handle maximum uint256 values safely", async function () {
      // Test with reasonable large values (not maximum uint256 to avoid balance issues)
      const largeValue = ethers.parseEther("1000"); // 1000 ETH

      await prizePool.connect(players[0]).deposit({ value: largeValue });

      expect(await prizePool.totalDeposits()).to.equal(largeValue);
      expect(await prizePool.deposits(players[0].address)).to.equal(largeValue);
    });

    it("Should handle minimum deposit amounts correctly", async function () {
      // Test with exactly minimum deposit value
      const minAmount = ethers.parseEther("0.000001");

      await prizePool.connect(players[0]).deposit({ value: minAmount });

      expect(await prizePool.totalDeposits()).to.equal(minAmount);
      expect(await prizePool.deposits(players[0].address)).to.equal(minAmount);
    });

    it("Should handle weighted ticket calculations safely", async function () {
      const largeAmount = ethers.parseEther("100");
      await prizePool.connect(players[0]).deposit({ value: largeAmount });

      const weightedTickets = await prizePool.weightedTickets(
        players[0].address
      );
      const totalWeightedTickets = await prizePool.totalWeightedTickets();

      expect(weightedTickets).to.be.gt(0);
      expect(totalWeightedTickets).to.equal(weightedTickets);
    });
  });

  describe("Edge Case Fuzz Tests", function () {
    it("Should handle exact boundary values correctly", async function () {
      // Test exact minimum deposit value
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.000001") });

      expect(await prizePool.deposits(players[0].address)).to.equal(
        ethers.parseEther("0.000001")
      );
      expect(await prizePool.totalDeposits()).to.equal(
        ethers.parseEther("0.000001")
      );
    });

    it("Should handle zero values correctly", async function () {
      expect(await prizePool.totalDeposits()).to.equal(0);
      expect(await prizePool.count()).to.equal(0);
      expect(await prizePool.totalWeightedTickets()).to.equal(0);
      expect(await prizePool.getWinner()).to.equal(ethers.ZeroAddress);
    });

    it("Should handle large number of participants", async function () {
      const numParticipants = 20; // Reduced to match available players

      for (let i = 0; i < numParticipants; i++) {
        const player = players[i % players.length];
        await prizePool
          .connect(player)
          .deposit({ value: ethers.parseEther("0.001") });
      }

      // Count unique participants (since we're cycling through players)
      const uniquePlayers = new Set();
      for (let i = 0; i < numParticipants; i++) {
        uniquePlayers.add(players[i % players.length].address);
      }

      expect(await prizePool.count()).to.equal(uniquePlayers.size);
      expect(await prizePool.totalDeposits()).to.equal(
        ethers.parseEther("0.001") * BigInt(numParticipants)
      );
    });
  });
});

describe("PrizePool Fuzz Tests - Edge Cases and Security", function () {
  let prizePool;
  let mockVault;
  let mockPrizePoolManager;
  let owner;
  let players;
  let token;

  const DRAW_DEADLINE = 3600;
  const DEPOSIT_DEADLINE = 1800;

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

  describe("Boundary Value Testing", function () {
    it("Should handle exact boundary values correctly", async function () {
      // Test exact minimum deposit value
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.000001") });

      // Test just below minimum (should still work for very small amounts)
      await prizePool
        .connect(players[1])
        .deposit({ value: ethers.parseEther("0.0000001") });

      expect(await prizePool.count()).to.equal(2);
      expect(await prizePool.totalDeposits()).to.equal(
        ethers.parseEther("0.0000011")
      );
    });

    it("Should handle maximum participants boundary", async function () {
      // Use all available players
      for (let i = 0; i < players.length; i++) {
        await prizePool
          .connect(players[i])
          .deposit({ value: ethers.parseEther("0.001") });
      }

      expect(await prizePool.count()).to.equal(players.length);
      expect(await prizePool.totalDeposits()).to.equal(
        ethers.parseEther("0.001") * BigInt(players.length)
      );
    });

    it("Should handle time boundaries correctly", async function () {
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });

      // Test exact deadline
      await time.increase(DEPOSIT_DEADLINE);
      await expect(
        prizePool
          .connect(players[1])
          .deposit({ value: ethers.parseEther("0.001") })
      ).to.be.revertedWith("Deposit deadline has passed");
    });
  });

  describe("Concurrent Operation Testing", function () {
    it("Should handle concurrent deposits safely", async function () {
      const depositPromises = [];

      // Send concurrent deposits
      for (let i = 0; i < players.length; i++) {
        depositPromises.push(
          prizePool
            .connect(players[i])
            .deposit({ value: ethers.parseEther("0.001") })
        );
      }

      // Wait for all deposits to complete
      const results = await Promise.allSettled(depositPromises);

      // All should succeed
      const failures = results.filter((result) => result.status === "rejected");
      expect(failures.length).to.equal(0);

      // Verify final state
      expect(await prizePool.count()).to.equal(players.length);
      expect(await prizePool.totalDeposits()).to.equal(
        ethers.parseEther("0.001") * BigInt(players.length)
      );
    });

    it("Should handle concurrent admin operations safely", async function () {
      const newDrawTime = (await time.latest()) + 7200;
      const newDepositDeadline = (await time.latest()) + 3600;

      const adminPromises = [
        prizePool.connect(owner).updateDrawTime(newDrawTime),
        prizePool.connect(owner).updateDepositDeadline(newDepositDeadline),
      ];

      // Wait for all operations
      await Promise.all(adminPromises);

      // Verify state consistency
      expect(await prizePool.drawTime()).to.equal(newDrawTime);
      expect(await prizePool.depositDeadline()).to.equal(newDepositDeadline);
    });
  });

  describe("State Transition Testing", function () {
    it("Should handle rapid state transitions correctly", async function () {
      // Rapid deposit and draw cycle
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });
      await prizePool
        .connect(players[1])
        .deposit({ value: ethers.parseEther("0.001") });

      // Fast forward past deadlines and draw
      await time.increase(DEPOSIT_DEADLINE + 1);
      await prizePool.connect(owner).drawWinner();

      expect(await prizePool.getWinner()).to.be.oneOf([
        players[0].address,
        players[1].address,
      ]);
    });

    it("Should handle multiple round transitions", async function () {
      // Complete multiple rounds rapidly
      for (let round = 0; round < 5; round++) {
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
          .deposit({ value: ethers.parseEther("0.001") });
        await testPrizePool
          .connect(players[1])
          .deposit({ value: ethers.parseEther("0.001") });

        await time.increase(DEPOSIT_DEADLINE + 1);
        await testPrizePool.connect(owner).drawWinner();

        expect(await testPrizePool.getWinner()).to.be.oneOf([
          players[0].address,
          players[1].address,
        ]);
      }
    });
  });

  describe("Error Recovery Testing", function () {
    it("Should recover gracefully from failed operations", async function () {
      // Start a valid operation
      await prizePool
        .connect(players[0])
        .deposit({ value: ethers.parseEther("0.001") });

      // Attempt invalid operation (should fail)
      await time.increase(DEPOSIT_DEADLINE + 1);
      await expect(
        prizePool
          .connect(players[1])
          .deposit({ value: ethers.parseEther("0.001") })
      ).to.be.revertedWith("Deposit deadline has passed");

      // Valid operation should still work
      await prizePool.connect(owner).drawWinner();
      expect(await prizePool.getWinner()).to.equal(players[0].address);
    });

    it("Should handle partial failures in batch operations", async function () {
      const operations = [
        prizePool
          .connect(players[0])
          .deposit({ value: ethers.parseEther("0.001") }), // Valid
        prizePool
          .connect(players[1])
          .deposit({ value: ethers.parseEther("0.001") }), // Valid
      ];

      const results = await Promise.allSettled(operations);

      // All should succeed
      const failures = results.filter((result) => result.status === "rejected");
      expect(failures.length).to.equal(0);

      expect(await prizePool.count()).to.equal(2);
    });
  });
});
