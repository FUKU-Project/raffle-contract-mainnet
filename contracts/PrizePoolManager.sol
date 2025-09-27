// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

import "./PrizePool.sol";

/**
 * @title PrizePoolManager
 * @notice Manages multiple prize pool contracts and provides centralized interface
 * @dev This contract allows creation and management of multiple prize pools
 * @dev Each prize pool can have different parameters for time and tokens
 * @dev Only owner can create new prize pools
 *
 * @dev Key features:
 *      - Create new prize pools with custom parameters
 *      - Store information of all prize pools
 *      - Provide interface to query prize pool list
 *
 * @author Fuku Team
 */
contract PrizePoolManager is Ownable {
    using Math for uint256;

    /**
     * @notice Constructor initializes contract with deployer as owner
     * @dev Calls Ownable constructor with msg.sender as owner
     */
    constructor() Ownable(msg.sender) {}

    /**
     * @notice Struct stores information of a prize pool
     * @dev Contains all necessary information to manage and query prize pool
     */
    struct PrizePoolStruct {
        string name; // Name of the prize pool
        string symbol; // Symbol of the prize pool
        address prizePoolAddress; // Address of the prize pool contract
        address tokenAddress; // Address of token used in prize pool
        address yieldProtocolAddress; // Address of yield protocol vault
        uint256 depositionDeadline; // Deposit deadline (timestamp)
        uint256 withdrawalTime; // Time when withdrawals are allowed (timestamp)
    }

    /// @notice Array storing all created prize pools
    /// @dev Each element is a PrizePoolStruct containing information of one prize pool
    PrizePoolStruct[] public prizePools;

    /**
     * @notice Event emitted when creating a new prize pool
     * @param prizePoolAddress Address of the newly created prize pool contract
     * @param tokenAddress Address of token used in prize pool
     * @param yieldProtocolAddress Address of yield protocol vault
     * @param name Name of the prize pool
     * @param symbol Symbol of the prize pool
     * @param depositionDeadline Deposit deadline
     * @param withdrawalTime Time when withdrawals are allowed
     */
    event PrizePoolCreated(
        address indexed prizePoolAddress,
        address indexed tokenAddress,
        address indexed yieldProtocolAddress,
        string name,
        string symbol,
        uint256 depositionDeadline,
        uint256 withdrawalTime
    );

    /**
     * @notice Creates a new prize pool with specified parameters
     * @dev Only owner can call this function
     * @dev Creates new PrizePool contract and stores information in prizePools array
     * @param name Name of the prize pool
     * @param symbol Symbol of the prize pool
     * @param yieldProtocolAddress Address of yield protocol vault for generating returns
     * @param token Address of ERC20 token used in prize pool
     * @param drawTime Time (seconds) until winner can be drawn
     * @param depositDeadline Time (seconds) until deposit deadline
     * @return pp Address of the newly created PrizePool contract
     * @custom:security Only owner can create prize pool
     * @custom:gas Gas cost depends on deploying new contract
     * @custom:emits PrizePoolCreated event with new prize pool information
     */
    function createPrizePool(
        string memory name,
        string memory symbol,
        address yieldProtocolAddress,
        address token,
        uint256 drawTime,
        uint256 depositDeadline
    ) public onlyOwner returns (PrizePool) {
        // Create new PrizePool contract with passed parameters
        PrizePool pp = new PrizePool(
            name,
            symbol,
            yieldProtocolAddress,
            token,
            address(this), // PrizePoolManager as pool manager
            drawTime,
            depositDeadline,
            msg.sender // Owner of prize pool is the caller
        );

        // Store prize pool information in array for management
        prizePools.push(
            PrizePoolStruct(
                name,
                symbol,
                address(pp),
                token,
                yieldProtocolAddress,
                pp.depositDeadline(),
                pp.drawTime()
            )
        );

        // Emit event to notify about new prize pool creation
        emit PrizePoolCreated(
            address(pp),
            token,
            yieldProtocolAddress,
            name,
            symbol,
            pp.depositDeadline(),
            pp.drawTime()
        );

        return pp;
    }

    /**
     * @notice Gets list of all created prize pools
     * @dev View function, does not change state
     * @dev Returns array containing information of all prize pools
     * @return PrizePoolStruct[] array containing information of all prize pools
     * @custom:gas Gas cost depends on number of prize pools (O(n))
     * @custom:view This function only reads data, does not change state
     */
    function fetchPools() public view returns (PrizePoolStruct[] memory) {
        // Return entire prizePools array
        return prizePools;
    }
}
