// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "../interfaces/IVault.sol";

/**
 * @title MockVault
 * @notice Mock implementation of a vault for testing purposes
 * @dev This contract simulates a yield protocol vault for testing PrizePool integration
 */
contract MockVault is ERC20, IVault {
    /// @notice Mock vault token
    address public token;

    /// @notice Mock total assets
    uint256 public totalAssets;

    /// @notice Mock price per share
    uint256 public pricePerShare;

    constructor() ERC20("Mock Vault", "MV") {
        token = address(0);
        totalAssets = 0;
        pricePerShare = 1e18; // 1:1 ratio
    }

    /**
     * @notice Mock deposit function
     * @param amount Amount to deposit
     * @return shares Number of shares minted
     */
    function deposit(uint256 amount) external payable returns (uint256) {
        totalAssets += amount;
        uint256 shares = amount; // 1:1 ratio for simplicity
        _mint(msg.sender, shares);
        return shares;
    }

    /**
     * @notice Mock withdraw function
     * @param shares Number of shares to burn
     * @return amount Amount withdrawn
     */
    function withdraw(uint256 shares) external returns (uint256) {
        require(shares <= totalAssets, "Insufficient assets");
        totalAssets -= shares;
        uint256 amount = shares; // 1:1 ratio for simplicity
        _burn(msg.sender, shares);
        return amount;
    }

    /**
     * @notice Mock function to get total assets
     * @return Total assets in the vault
     */
    function getTotalAssets() external view returns (uint256) {
        return totalAssets;
    }

    /**
     * @notice Mock function to get price per share
     * @return Price per share
     */
    function getPricePerShare() external view returns (uint256) {
        return pricePerShare;
    }
}
