# Fuku

## Brief Overview

---

Fuku is a no-loss lottery DeFi protocol that allows users to deposit funds into a pool, and a winner is randomly selected from the pool to receive the interest generated on the deposited funds.

The above idea is inspired by the PoolTogether protocol but with a simplified approach. Fuku offers a risk-free way for users to participate in a prize draw with their deposits.

## Objectives

---

The key features of this project:

1. Build a contract system that takes the deposited funds of all users and allows for a fair distribution of prizes.

2. Implement a fair winner selection mechanism that distributes the prize to a randomly selected participant, with higher chances for larger and earlier deposits.

## Problem it solves

---

Fuku offers a risk-free decentralized way for users to participate in prize draws with the following features:

1. Give users an opportunity to win prizes while keeping their principal safe.
2. Prize draws at Fuku are transparent: anyone can confirm who won, when, and why.
3. It incentivizes early participation and larger deposits through a weighted ticket system.
4. No one but you has access to your deposited funds. Users can redeem their money from the pool after the draw time.

## High Level Implementation Overview

---

Here's how the protocol works:

1. Participants deposit their funds into a prize pool before the deposit deadline.

2. Each deposit generates weighted tickets based on the deposit amount and timing - larger deposits and earlier deposits receive more weighted tickets.

3. After the deposit deadline, a winner is randomly selected from all participants, with chances proportional to their weighted tickets.

4. The winner receives their original deposit plus the prize (interest), while other participants can withdraw their original deposits.

5. Participants who do not win still receive their original deposit back, making Fuku a no-loss prize game.

---

## Technical Flow

Below is an overview of the end-to-end system flow for Fuku, from when a user deposits funds until they claim their returns.

---

## 1. User Deposit Phase

- **User Action:**  
  A user sends funds (via a payable transaction) to the **PrizePool** contract by calling its `deposit()` function before the deposit deadline.
- **Internal Updates:**
  - The contract records the deposit in a mapping (tracking the user's deposited amount).
  - If it's the user's first deposit in that round, the user's address is stored in an index mapping and the deposit time is recorded.
  - The total deposits for the round are updated accordingly.
  - Weighted tickets are calculated based on:
    - Deposit amount (larger deposits = more tickets)
    - Deposit time (earlier deposits = more tickets)

---

## 2. Winner Selection Phase

- **End of Deposit Period:**  
  Once the deposit deadline is reached, no further deposits are accepted for the current round.
- **Weighted Random Winner Draw:**
  - The contract owner calls `drawWinner()` to randomly select one depositor as the round's winner.
  - The selection is weighted - users with more weighted tickets have a higher chance of winning.
  - The randomness is generated using block parameters (such as `block.timestamp` and `block.prevrandao`).
  - An event is emitted to announce the winner.

---

## 3. Claim and Distribution Phase

- **Claim Process:**
  - After the draw time (ensured by checking `block.timestamp` against `drawTime`), participants can call the `withdraw()` function.
  - When withdrawing:
    - The system determines if the user is the winner:
      - **Winner:** Receives their original deposit plus the prize (interest).
      - **Non-winners:** Receive only their original deposit back.
    - The funds are transferred to the user.
- **Final State Updates:**
  - The user's deposit records are cleared so that funds cannot be claimed twice.

---

## Weighted Ticket System

Fuku uses a weighted ticket system to determine each participant's chance of winning:

1. **Deposit Amount**: Larger deposits receive proportionally more tickets.
2. **Deposit Timing**: Earlier deposits receive more tickets based on how early they were made.
3. **Calculation**: `weightedTickets = depositAmount * (depositDeadline - depositTime)`

This system incentivizes both larger deposits and early participation, creating a more engaging experience while maintaining the no-loss guarantee.

Users can check their winning chances at any time using the `getWinChance()` function, which returns their odds in basis points (1/100 of a percent).

---

## Diagrammatic Summary

```
User → (Deposit funds) → PrizePool.deposit()
           │
           ▼
       Record deposit, calculate weighted tickets, update totals
           │
           ▼
       (After deposit deadline)
           │
           ▼
Owner → PrizePool.drawWinner() → Weighted random winner selection
           │
           ▼
       (After draw time)
           │
           ▼
Users → PrizePool.withdraw() → Receive deposit (winner also gets interest)
```

---

## Summary

- **Initial Phase:** Users deposit funds into the PrizePool contract before a set deadline, receiving weighted tickets based on amount and timing.
- **Winner Selection:** After deposits close, the contract owner selects a random winner using a weighted selection algorithm.
- **Redemption Phase:** Users then call `withdraw()` to retrieve their original deposit, with the winner also receiving the prize.

This simplified flow ensures that users participate in a transparent, fair no-loss lottery while maintaining access to their principal deposits.

## Admin Functions

The contract includes administrative functions to manage the prize pool:

- `updateDrawTime`: Allows the owner to update the draw time (before a winner is drawn)
- `updateDepositDeadline`: Allows the owner to update the deposit deadline
- `drawWinner`: Allows the owner to trigger the winner selection process

All admin actions emit events for transparency and auditability.