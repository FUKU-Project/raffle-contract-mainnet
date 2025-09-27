// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

import "../interfaces/IPrizePoolManager.sol";

/**
 * @title MockPrizePoolManager
 * @notice Mock implementation of IPrizePoolManager for testing purposes
 * @dev This contract simulates a prize pool manager for testing PrizePool integration
 */
contract MockPrizePoolManager is IPrizePoolManager {
    /// @notice Mock prize pools array
    address[] public prizePools;

    /// @notice Mock active prize pools count
    uint256 public activePrizePools;

    /// @notice Mock user deposits mapping
    mapping(address => uint256) public userDeposits;

    constructor() {
        activePrizePools = 0;
    }

    /**
     * @notice Mock implementation of updateUserDeposit
     * @param _amount Amount to update
     * @param _user User address
     * @param _pool Pool address
     */
    function updateUserDeposit(
        uint256 _amount,
        address _user,
        address _pool
    ) external override {
        userDeposits[_user] = _amount;
    }

    /**
     * @notice Mock implementation of getUserTotalDeposit
     * @param _user User address
     * @return Total deposit amount for the user
     */
    function getUserTotalDeposit(
        address _user
    ) external view override returns (uint256) {
        return userDeposits[_user];
    }

    /**
     * @notice Mock function to add a prize pool
     * @param prizePool Address of the prize pool to add
     */
    function addPrizePool(address prizePool) external {
        prizePools.push(prizePool);
        activePrizePools++;
    }

    /**
     * @notice Mock function to remove a prize pool
     * @param prizePool Address of the prize pool to remove
     */
    function removePrizePool(address prizePool) external {
        for (uint256 i = 0; i < prizePools.length; i++) {
            if (prizePools[i] == prizePool) {
                prizePools[i] = prizePools[prizePools.length - 1];
                prizePools.pop();
                activePrizePools--;
                break;
            }
        }
    }

    /**
     * @notice Mock function to get all prize pools
     * @return pools Array of prize pool addresses
     */
    function getAllPrizePools() external view returns (address[] memory) {
        return prizePools;
    }

    /**
     * @notice Mock function to get active prize pools count
     * @return count Number of active prize pools
     */
    function getActivePrizePoolsCount() external view returns (uint256) {
        return activePrizePools;
    }
}
