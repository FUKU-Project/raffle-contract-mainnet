// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

/**
 * @title IVault
 * @notice Simple vault interface for testing purposes
 * @dev This interface provides basic vault functionality
 */
interface IVault {
    function deposit(uint256 amount) external payable returns (uint256);

    function withdraw(uint256 shares) external returns (uint256);

    function getTotalAssets() external view returns (uint256);

    function getPricePerShare() external view returns (uint256);
}
