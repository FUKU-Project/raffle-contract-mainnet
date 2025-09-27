// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.15;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

interface IPrizePoolManager {
    function updateUserDeposit(uint256 _amount, address _user, address _pool) external;

    function getUserTotalDeposit(address _user) external view returns (uint256);
}
