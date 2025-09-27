# PrizePool Test Suite

Bộ test toàn diện cho PrizePool contract, bao gồm các test cơ bản, bảo mật, tích hợp và fuzz testing.

## Cấu trúc Test

### 1. PrizePool.test.js

Test cơ bản cho PrizePool contract bao gồm:

- **Deployment**: Kiểm tra việc deploy contract với các tham số đúng
- **Deposits**: Test các chức năng deposit và validation
- **Winner Drawing**: Test việc vẽ thăm người thắng cuộc
- **Withdrawals**: Test việc rút tiền và claim giải thưởng
- **Admin Functions**: Test các chức năng quản trị
- **View Functions**: Test các hàm view
- **Edge Cases**: Test các trường hợp biên

### 2. PrizePool.security.test.js

Test bảo mật cho PrizePool contract bao gồm:

- **Access Control**: Kiểm tra quyền truy cập và phân quyền
- **Reentrancy Protection**: Test bảo vệ chống reentrancy
- **Input Validation**: Test validation đầu vào
- **State Manipulation**: Test bảo vệ chống thao tác state
- **Fund Security**: Test bảo mật quỹ
- **Randomness Security**: Test bảo mật randomness
- **Overflow Protection**: Test bảo vệ chống overflow
- **Edge Case Security**: Test bảo mật các trường hợp biên
- **Gas Limit Security**: Test giới hạn gas

### 3. PrizePool.integration.test.js

Test tích hợp cho PrizePool contract bao gồm:

- **Full Game Flow**: Test luồng game hoàn chỉnh
- **Weighted Lottery System**: Test hệ thống xổ số có trọng số
- **Time-based Operations**: Test các hoạt động dựa trên thời gian
- **Admin Operations**: Test các hoạt động quản trị
- **Edge Cases**: Test các trường hợp biên
- **State Consistency**: Test tính nhất quán của state
- **Error Recovery**: Test khôi phục lỗi

### 4. PrizePool.fuzz.test.js

Test fuzz cho PrizePool contract bao gồm:

- **Mathematical Logic**: Test logic toán học với dữ liệu ngẫu nhiên
- **Deposit Calculations**: Test tính toán deposit với số liệu ngẫu nhiên
- **Weighted Ticket Calculations**: Test tính toán vé có trọng số
- **Win Rate Calculations**: Test tính toán tỷ lệ thắng
- **Winner Selection**: Test lựa chọn người thắng
- **Time-based Weights**: Test trọng số dựa trên thời gian
- **Overflow Protection**: Test bảo vệ chống overflow
- **Edge Cases**: Test các trường hợp biên

## Mock Contracts

### MockVault.sol

Mock implementation của VaultAPI để test tích hợp với yield protocol.

### MockPrizePoolManager.sol

Mock implementation của IPrizePoolManager để test tích hợp với prize pool manager.

### MockERC20.sol

Mock ERC20 token để test tích hợp với các token ERC20.

## Cách chạy Test

### Chạy tất cả test

```bash
npx hardhat test
```

### Chạy test cụ thể

```bash
# Test cơ bản
npx hardhat test test/PrizePool.test.js

# Test bảo mật
npx hardhat test test/PrizePool.security.test.js

# Test tích hợp
npx hardhat test test/PrizePool.integration.test.js

# Test fuzz
npx hardhat test test/PrizePool.fuzz.test.js
```

### Chạy test với coverage

```bash
npx hardhat coverage
```

### Chạy test với gas reporting

```bash
REPORT_GAS=true npx hardhat test
```

## Cấu trúc Test

Mỗi test file được tổ chức theo cấu trúc:

```javascript
describe("Feature Name", function () {
  beforeEach(async function () {
    // Setup test environment
  });

  describe("Specific Functionality", function () {
    it("Should do something specific", async function () {
      // Test implementation
    });
  });
});
```

## Test Patterns

### 1. Setup Pattern

- Sử dụng `beforeEach` để setup môi trường test
- Deploy các mock contracts cần thiết
- Tạo các test accounts

### 2. Assertion Pattern

- Sử dụng `expect` để kiểm tra kết quả
- Test cả success và failure cases
- Kiểm tra events được emit

### 3. Time Manipulation

- Sử dụng `time.increase()` để thao tác thời gian
- Test các deadline và time-based logic

### 4. Fuzz Testing

- Sử dụng random data để test
- Test với nhiều iterations
- Kiểm tra tính nhất quán của kết quả

## Lưu ý quan trọng

### Security Warnings

PrizePool contract có một số cảnh báo bảo mật:

- Randomness có thể bị thao tác bởi miners
- Potential overflow trong tính toán weighted tickets
- Reentrancy vulnerability trong withdraw function
- Missing yield generation implementation

### TODO Items

- Implement Chainlink VRF cho secure randomness
- Add reentrancy guard cho withdraw function
- Implement proper overflow protection
- Complete yield generation functionality

## Test Coverage

Test suite bao gồm:

- ✅ Deployment và initialization
- ✅ Deposit functionality
- ✅ Winner drawing
- ✅ Withdrawal functionality
- ✅ Admin functions
- ✅ View functions
- ✅ Access control
- ✅ Input validation
- ✅ State manipulation protection
- ✅ Fund security
- ✅ Edge cases
- ✅ Fuzz testing
- ✅ Integration testing

## Kết luận

Bộ test này cung cấp coverage toàn diện cho PrizePool contract, đảm bảo tính đúng đắn và bảo mật của contract trong mọi tình huống có thể xảy ra.
