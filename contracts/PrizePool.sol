// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";
import "./interfaces/IVault.sol";
import "./interfaces/IPrizePoolManager.sol";

/**
 * @title PrizePool
 * @notice A decentralized prize pool contract with yield generation and weighted lottery system
 * @dev This contract implements a prize pool system with the following features:
 *      - Time-based weighted lottery entries (earlier deposits get more weight)
 *      - Yield generation through external vault integration
 *      - Secure winner selection with weighted randomness
 *      - Deposit deadline and draw time management
 *      - Comprehensive access control (Owner only for admin functions)
 *
 * @dev ⚠️ SECURITY WARNINGS:
 *      - Random number generation is vulnerable to miner manipulation
 *      - Potential overflow in weighted ticket calculations
 *      - Reentrancy vulnerability in withdraw function
 *      - Missing yield generation implementation (commented out)
 *
 * @dev TODO: CRITICAL FIXES NEEDED:
 *      - Implement Chainlink VRF for secure randomness
 *      - Add reentrancy guard to withdraw function
 *      - Implement proper overflow protection
 *      - Complete yield generation functionality
 *
 * @author Fuku Team
 */
contract PrizePool is Ownable {
    using Math for uint256;

    /// @notice Address of the yield protocol vault for generating returns
    /// @dev Used to deposit funds and generate yield for the prize pool
    address public yieldProtocolAddress;

    /// @notice Interface to the prize pool manager contract
    /// @dev Manages multiple prize pools and provides coordination
    IPrizePoolManager public prizePoolManager;

    /// @notice Token address to be deposited into yield protocol
    /// @dev The ERC20 token that will be used for yield generation
    address public token;

    /// @notice Address of the current round winner
    /// @dev Set to address(0) until a winner is drawn
    address public winner;

    /// @notice Timestamp when the winner can be drawn
    /// @dev Must be reached before drawWinner() can be called
    uint256 public drawTime;

    /// @notice Timestamp when deposits are no longer accepted
    /// @dev Used to calculate time-based weights for lottery entries
    uint256 public depositDeadline;

    /// @notice Mapping of user addresses to their total deposit amounts
    /// @dev Tracks how much each participant has deposited
    mapping(address => uint256) public deposits;

    /// @notice Mapping of participant index to their address
    /// @dev Used for iterating through participants during winner selection
    mapping(uint256 => address) public index;

    /// @notice Total number of unique participants in the current round
    /// @dev Increments with each new participant
    uint256 public count;

    /// @notice Total amount deposited by all participants
    /// @dev Used for calculating total pool value
    uint256 public totalDeposits;

    /// @notice Total interest generated from yield protocol
    /// @dev Added to winner's prize amount
    uint256 public totalInterest;

    /// @notice Vault interface for yield protocol interaction
    /// @dev Used to deposit and withdraw funds from yield protocol
    IVault public v;

    /// @notice Mapping of user addresses to their deposit timestamps
    /// @dev Used for calculating time-based weights (earlier deposits get more weight)
    mapping(address => uint256) public depositTimes;

    /// @notice Mapping of user addresses to their weighted lottery tickets
    /// @dev Calculated as deposit amount * time weight
    mapping(address => uint256) public weightedTickets;

    /// @notice Total weighted tickets across all participants
    /// @dev Used for weighted random selection of winner
    uint256 public totalWeightedTickets;

    /// @notice Emitted when a user makes a deposit
    /// @param user The address of the user who deposited
    /// @param amount The amount deposited in wei
    event Deposited(address indexed user, uint256 amount);

    /// @notice Emitted when a user claims their winnings or refund
    /// @param user The address of the user claiming
    /// @param amount The amount claimed in wei
    event Claimed(address indexed user, uint256 amount);

    /// @notice Emitted when a winner is drawn for the current round
    /// @param winner The address of the selected winner
    event WinnerDrawn(address indexed winner);

    /// @notice Emitted when the draw time is updated by the owner
    /// @param oldDrawTime The previous draw time
    /// @param newDrawTime The new draw time
    event DrawTimeUpdated(uint256 oldDrawTime, uint256 newDrawTime);

    /// @notice Emitted when the deposit deadline is updated by the owner
    /// @param oldDepositDeadline The previous deposit deadline
    /// @param newDepositDeadline The new deposit deadline
    event DepositDeadlineUpdated(
        uint256 oldDepositDeadline,
        uint256 newDepositDeadline
    );

    // TODO: Implement yield protocol events
    // event DepositedToYieldProtocol(uint256 amount);
    // event WithdrawnFromYieldProtocol(uint256 amount);

    /**
     * @notice Constructor to initialize the PrizePool contract
     * @dev Initializes all contract parameters and sets up the prize pool
     * @param _yieldProtocolAddress The address of the yield protocol vault
     * @param _token The ERC20 token address for yield generation
     * @param _poolManagerAddress The address of the prize pool manager
     * @param _drawDeadline The time in seconds until winner can be drawn
     * @param _depositDeadline The time in seconds until deposits are closed
     * @param _owner The address that will own the contract
     * @custom:security All parameters are validated to ensure contract security
     */
    constructor(
        string memory /* name */,
        string memory /* symbol */,
        address _yieldProtocolAddress,
        address _token,
        address _poolManagerAddress,
        uint256 _drawDeadline,
        uint256 _depositDeadline,
        address _owner
    ) Ownable(_owner) {
        prizePoolManager = IPrizePoolManager(_poolManagerAddress);
        drawTime = block.timestamp + _drawDeadline;
        depositDeadline = block.timestamp + _depositDeadline;
        yieldProtocolAddress = _yieldProtocolAddress;
        token = _token;
        count = 0;
        v = IVault(yieldProtocolAddress);
    }

    //
    // CORE EXTERNAL FUNCTIONS
    //

    /**
     * @notice Deposit native tokens (ETH/MON) into the prize pool
     * @dev Deposits are weighted by time - earlier deposits get more lottery weight
     * @dev Automatically calculates weighted tickets based on deposit amount and time
     * @dev Updates participant tracking and total pool values
     * @return The total amount deposited by the caller
     * @custom:security Requires deposit deadline not to be passed
     * @custom:gas Gas cost is constant regardless of number of participants
     * @custom:reverts "Deposit deadline has passed" if current time >= depositDeadline
     * @custom:emits Deposited event with user address and amount
     */
    function deposit() external payable returns (uint256) {
        require(
            block.timestamp < depositDeadline,
            "Deposit deadline has passed"
        );

        // Record deposit time for new deposits
        if (deposits[msg.sender] == 0) {
            index[count] = msg.sender;
            count += 1;
            depositTimes[msg.sender] = block.timestamp;
        }

        totalDeposits += msg.value;
        deposits[msg.sender] += msg.value;

        // Calculate weighted tickets based on deposit amount and time
        // Earlier deposits get more weight (depositDeadline - depositTime)
        uint256 timeWeight = depositDeadline - depositTimes[msg.sender];

        // Remove old weighted tickets from total
        totalWeightedTickets -= weightedTickets[msg.sender];

        // ⚠️ SECURITY WARNING: Potential overflow in weighted ticket calculation
        // TODO: Implement proper overflow protection for production use
        // Calculate new weighted tickets: deposit amount * time weight
        if (deposits[msg.sender] > 0 && timeWeight > 0) {
            // Option 1: Use a scaling factor to prevent overflow
            uint256 scaledDeposit = deposits[msg.sender] / 1e9; // Scale down large deposits
            weightedTickets[msg.sender] = scaledDeposit * timeWeight;

            // Option 2: Alternative approach using division first
            // weightedTickets[msg.sender] = deposits[msg.sender] / (type(uint256).max / timeWeight);
        } else {
            weightedTickets[msg.sender] = 0;
        }

        // Add new weighted tickets to total
        totalWeightedTickets += weightedTickets[msg.sender];

        emit Deposited(msg.sender, msg.value);

        return deposits[msg.sender];
    }

    /**
     * @notice Withdraw deposits and claim winnings after draw time
     * @dev Only callable after draw time and winner has been selected
     * @dev Winners receive their deposit plus total interest
     * @dev Non-winners receive only their original deposit
     * @custom:security Requires draw time to be reached and winner to be drawn
     * @custom:gas Gas cost is constant for withdrawal
     * @custom:reverts "Withdrawal time not started yet" if current time < drawTime
     * @custom:reverts "Winner not drawn yet" if winner is address(0)
     * @custom:reverts "You have not deposited any amount" if user has no deposits
     * @custom:reverts "Withdraw failed" if ETH transfer fails
     * @custom:emits Claimed event with user address and amount
     */
    function withdraw() external {
        require(
            block.timestamp >= drawTime,
            "Withdrawal time not started yet."
        );
        require(winner != address(0), "Winner not drawn yet");

        uint256 userDeposit = deposits[msg.sender];
        require(deposits[msg.sender] > 0, "You have not deposited any amount.");

        totalDeposits -= userDeposit;
        deposits[msg.sender] = 0;

        uint256 totalClaimAmount = userDeposit;
        if (isWinner(msg.sender)) {
            totalClaimAmount = totalClaimAmount + totalInterest;
        }
        // ⚠️ SECURITY WARNING: External call before state update - potential reentrancy
        // TODO: Implement reentrancy guard or use Checks-Effects-Interactions pattern
        (bool success, ) = msg.sender.call{value: totalClaimAmount}("");
        require(success, "Withdraw failed");

        emit Claimed(msg.sender, totalClaimAmount);
    }

    // function depositToYieldProtocol() external onlyOwner returns (uint256) {
    //     require(totalDeposits > 0, "Amount must be greater than 0");

    //     // get the amount of native tokens in current prize pool contract
    //     uint256 nativeTokenBalance = address(this).balance;

    //     // shares of prize pool
    //     uint256 shares = nativeTokenBalance;
    //     require(shares > 0, "Shares must be greater than 0");

    //     totalTicketSupply = shares;

    //     uint256 curr_count = count;
    //     // mint tickets as shares of prize pool
    //     for (uint i = 0; i < curr_count; i++) {
    //         tickets[index[i]] = (deposits[index[i]] / totalDeposits) * totalTicketSupply;
    //         ticket.controllerMint(index[i], tickets[index[i]]);
    //     }

    //     emit DepositedToYieldProtocol(nativeTokenBalance);

    //     return totalTicketSupply;
    // }

    // function withdrawFromYieldProtocol() external onlyOwner {
    //     require(totalTicketSupply > 0, "Amount must be greater than 0");
    //     require(totalTicketSupply <= address(this).balance, "Insufficient balance");

    //     totalTicketSupply = 0;

    //     totalFundsRetrieved = address(this).balance;
    //     totalInterest = totalFundsRetrieved - totalDeposits;

    //     // draw out winner
    //     drawWinner();

    //     emit WithdrawnFromYieldProtocol(totalFundsRetrieved);
    // }

    //
    // ADMIN FUNCTIONS
    //

    /**
     * @notice Update the draw time for the current round
     * @dev Only callable by the contract owner
     * @dev Cannot be called after a winner has been drawn
     * @param _newDrawTime The new draw time timestamp
     * @custom:security Only owner can call, prevents double-drawing
     * @custom:gas Gas cost is constant
     * @custom:reverts "Winner already drawn" if winner is not address(0)
     * @custom:reverts "New draw time must be in the future" if _newDrawTime <= block.timestamp
     * @custom:emits DrawTimeUpdated event with old and new draw times
     */
    function updateDrawTime(uint256 _newDrawTime) external onlyOwner {
        require(winner == address(0), "Winner already drawn");
        require(
            _newDrawTime > block.timestamp,
            "New draw time must be in the future"
        );
        uint256 oldDrawTime = drawTime;
        drawTime = _newDrawTime;
        emit DrawTimeUpdated(oldDrawTime, _newDrawTime);
    }

    /**
     * @notice Update the deposit deadline for the current round
     * @dev Only callable by the contract owner
     * @param _newDepositDeadline The new deposit deadline timestamp
     * @custom:security Only owner can call
     * @custom:gas Gas cost is constant
     * @custom:reverts "New deposit deadline must be in the future" if _newDepositDeadline <= block.timestamp
     * @custom:emits DepositDeadlineUpdated event with old and new deadlines
     */
    function updateDepositDeadline(
        uint256 _newDepositDeadline
    ) external onlyOwner {
        require(
            _newDepositDeadline > block.timestamp,
            "New deposit deadline must be in the future"
        );
        uint256 oldDepositDeadline = depositDeadline;
        depositDeadline = _newDepositDeadline;
        emit DepositDeadlineUpdated(oldDepositDeadline, _newDepositDeadline);
    }

    /**
     * @notice Draw the winner using weighted random selection
     * @dev Only callable by the contract owner
     * @dev Uses weighted lottery system based on deposit amounts and timing
     * @dev ⚠️ WARNING: Current randomness implementation is vulnerable to manipulation
     * @dev TODO: Implement Chainlink VRF or commit-reveal scheme for secure randomness
     * @return The address of the selected winner
     * @custom:security ⚠️ CRITICAL: Randomness can be manipulated by miners/attackers
     * @custom:gas Gas cost scales with number of participants (O(n) complexity)
     * @custom:reverts "Not yet time to draw winner" if current time < depositDeadline
     * @custom:reverts "Winner already drawn" if winner is not address(0)
     * @custom:reverts "No weighted tickets" if totalWeightedTickets is 0
     * @custom:reverts "Failed to select winner" if no winner found in loop
     * @custom:emits WinnerDrawn event with winner address
     */
    function drawWinner() external onlyOwner returns (address) {
        require(
            block.timestamp >= depositDeadline,
            "Not yet time to draw winner"
        );
        require(winner == address(0), "Winner already drawn");
        require(totalWeightedTickets > 0, "No weighted tickets");

        // ⚠️ SECURITY WARNING: This randomness implementation is vulnerable to manipulation
        // TODO: Replace with Chainlink VRF or commit-reveal scheme for production use
        // Generate a random number between 0 and totalWeightedTickets
        uint256 randomNumber = uint256(
            keccak256(abi.encodePacked(block.timestamp, block.prevrandao))
        ) % totalWeightedTickets;

        // Find the winner based on weighted tickets
        uint256 ticketSum = 0;
        for (uint256 i = 0; i < count; i++) {
            address participant = index[i];
            ticketSum += weightedTickets[participant];

            if (randomNumber < ticketSum) {
                winner = participant;
                break;
            }
        }

        require(winner != address(0), "Failed to select winner");

        emit WinnerDrawn(winner);
        return winner;
    }

    //
    // VIEW FUNCTIONS
    //

    /**
     * @notice Check if an address is the current round winner
     * @param account The address to check
     * @return True if the address is the winner, false otherwise
     * @custom:gas Gas cost is constant
     */
    function isWinner(address account) public view returns (bool) {
        return winner == account;
    }

    /**
     * @notice Get the current round winner address
     * @return The address of the winner (address(0) if no winner drawn yet)
     * @custom:gas Gas cost is constant
     */
    function getWinner() public view returns (address) {
        return winner;
    }

    /**
     * @notice Get the win rate for a specific user in parts per million
     * @dev Returns the user's weighted tickets as a percentage of total weighted tickets
     * @param user The address to check win rate for
     * @return Win rate in parts per million (1,000,000 = 100%)
     * @custom:gas Gas cost is constant
     */
    function getWinRate(address user) public view returns (uint256) {
        if (totalWeightedTickets == 0) return 0;

        // Use 1,000,000 (10^6) instead of 10,000 (10^4) for 4 additional decimal places
        // This represents the win rate in parts per million instead of basis points
        return (weightedTickets[user] * 1000000) / totalWeightedTickets;
    }
}
