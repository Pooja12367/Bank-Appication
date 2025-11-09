const express = require("express");
const router = express.Router();
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const auth = require("../middleware/auth");
const admin = require("../middleware/admin");

// Helper - Password validation
function isValidPassword(password) {
  const regex = /^(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*])[A-Za-z\d!@#$%^&*]{8,}$/;
  return regex.test(password);
}

// Calculate age
function calculateAge(dobStr) {
  const dob = new Date(dobStr);
  const diff = Date.now() - dob.getTime();
  const age = new Date(diff).getUTCFullYear() - 1970;
  return age;
}

// Register
router.post("/register", async (req, res) => {
  try {
    const { name, phone, password, dob, pin } = req.body;

    if (!name || !phone || !password || !dob || !pin) {
      return res.status(400).json({ msg: "All fields are required" });
    }

    const age = calculateAge(dob);
    if (age < 18)
      return res.status(400).json({ msg: "Must be 18 years or older" });

    if (!isValidPassword(password)) {
      return res.status(400).json({
        msg: "Password must be 8+ characters, include uppercase, number, and symbol.",
      });
    }

    const existingUser = await User.findOne({ phone });
    if (existingUser)
      return res.status(400).json({ msg: "Phone already registered" });

    const hashedPass = await bcrypt.hash(password, 10);
    const hashedPin = await bcrypt.hash(pin, 10);

    const user = new User({
      name,
      phone,
      password: hashedPass,
      pin: hashedPin,
      dob,
      age,
    });
    await user.save();

    res.status(201).json({ msg: "Registration successful" });
  } catch (err) {
    res.status(500).json({ msg: "Server error", err });
  }
});

//  Login
router.post("/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    // Validate input
    if (!phone || !password) {
      return res.status(400).json({ msg: "Please enter all fields" });
    }

    // Find user
    const user = await User.findOne({ phone });
    if (!user) {
      return res.status(400).json({ msg: "User does not exist" });
    }

    // Validate password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ msg: "Invalid credentials" });
    }

    // Create token
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1d",
    });

    // Send response
    res.json({
      token,
      name: user.name,
      phone: user.phone,
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});


router.get("/users", async(req, res) => {
  try {
    const users = await User.find();
    res.json(users);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
})

// Get Balance
router.get("/balance", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    res.json({ balance: user.balance });
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

//  Deposit (no PIN; records transaction)
router.post("/deposit", auth, async (req, res) => {
  try {
    const { amount } = req.body;
    const amt = Number(amount);
    if (!amt || amt < 10 || amt > 50000)
      return res.status(400).json({ msg: "Deposit must be ₹10 to ₹50,000" });

    const user = await User.findById(req.user.id);
    const balanceBefore = user.balance;
    user.balance += amt;

    user.transactions.push({
      type: "deposit",
      amount: amt,
      details: `Deposited ₹${amt}`,
      balanceAfter: user.balance,
    });

    await user.save();

    res.json({ msg: `Deposited ₹${amt}`, balance: user.balance });
  } catch (err) {
    console.error("Deposit error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});

//  Withdraw (requires PIN; min 10, max 25000; records transaction)
router.post("/withdraw", auth, async (req, res) => {
  try {
    const { amount, pin } = req.body;
    const amt = Number(amount);
    if (!amt || amt < 10 || amt > 25000)
      return res.status(400).json({ msg: "Withdraw must be ₹10 to ₹25,000" });

    const user = await User.findById(req.user.id);
    const pinMatch = await bcrypt.compare(pin || "", user.pin);
    if (!pinMatch) return res.status(400).json({ msg: "Invalid PIN" });

    if (user.balance < amt)
      return res.status(400).json({ msg: "Insufficient balance" });

    const balanceBefore = user.balance;
    user.balance -= amt;

    user.transactions.push({
      type: "withdraw",
      amount: amt,
      details: `Withdrawn ₹${amt}`,
      balanceAfter: user.balance,
    });

    await user.save();

    res.json({ msg: `Withdrawn ₹${amt}`, balance: user.balance });
  } catch (err) {
    console.error("Withdraw error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});

//  Transfer (requires PIN; charges for different bank; records for both users)
router.post("/transfer", auth, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    const { phone, amount, pin, bankType } = req.body;
    const amt = Number(amount);

    const sender = await User.findById(req.user.id).session(session);
    const receiver = await User.findOne({ phone }).session(session);
    if (!receiver) return res.status(404).json({ msg: "Recipient not found" });

    const pinMatch = await bcrypt.compare(pin || "", sender.pin);
    if (!pinMatch) return res.status(400).json({ msg: "Invalid PIN" });

    let charge = bankType === "different" ? 11 : 0;
    const total = amt + charge;

    if (!amt || amt < 10 || amt > 25000) {
      return res
        .status(400)
        .json({ msg: "Transfer amount must be ₹10 to ₹25,000" });
    }

    if (sender.balance < total)
      return res.status(400).json({ msg: "Insufficient balance" });

    // Perform transfer
    const senderBalanceBefore = sender.balance;
    const receiverBalanceBefore = receiver.balance;
    
    sender.balance -= total;
    receiver.balance += amt;

    sender.transactions.push({
      type: "transfer-out",
      amount: amt,
      details: `To ${phone}${charge ? ` (₹${charge} fee)` : ""}`,
      balanceAfter: sender.balance,
    });

    receiver.transactions.push({
      type: "transfer-in",
      amount: amt,
      details: `From ${sender.phone}`,
      balanceAfter: receiver.balance,
    });

    await sender.save({ session });
    await receiver.save({ session });
    
    await session.commitTransaction();
    session.endSession();

    res.json({
      msg: `Transferred ₹${amt} to ${phone}${charge ? ` (₹${charge} charge)` : ""}`,
      balance: sender.balance,
    });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    console.error("Transfer error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});

// Top-Up (requires PIN; records transaction)
router.post("/topup", auth, async (req, res) => {
  try {
    const { phone, amount, pin } = req.body;
    const amt = Number(amount);

    const user = await User.findById(req.user.id);
    const pinMatch = await bcrypt.compare(pin || "", user.pin);
    if (!pinMatch) return res.status(400).json({ msg: "Invalid PIN" });

    if (!amt || amt < 10)
      return res.status(400).json({ msg: "Minimum top-up is ₹10" });
    if (user.balance < amt)
      return res.status(400).json({ msg: "Insufficient balance" });

    const balanceBefore = user.balance;
    user.balance -= amt;

    user.transactions.push({
      type: "topup",
      amount: amt,
      details: `Mobile top-up to ${phone}`,
      balanceAfter: user.balance,
    });

    await user.save();

    res.json({ msg: `Topped up ₹${amt} to ${phone}`, balance: user.balance });
  } catch (err) {
    console.error("Top-up error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});

// Load eSewa (requires PIN; records transaction)
router.post("/esewa", auth, async (req, res) => {
  try {
    const { id, amount, pin } = req.body;
    const amt = Number(amount);

    const user = await User.findById(req.user.id);
    const pinMatch = await bcrypt.compare(pin || "", user.pin);
    if (!pinMatch) return res.status(400).json({ msg: "Invalid PIN" });

    if (!amt || amt < 10)
      return res.status(400).json({ msg: "Minimum load is ₹10" });
    if (user.balance < amt)
      return res.status(400).json({ msg: "Insufficient balance" });

    const balanceBefore = user.balance;
    user.balance -= amt;

    user.transactions.push({
      type: "esewa",
      amount: amt,
      details: `Loaded to eSewa ID ${id}`,
      balanceAfter: user.balance,
    });

    await user.save();

    res.json({
      msg: `Loaded ₹${amt} to eSewa ID ${id}`,
      balance: user.balance,
    });
  } catch (err) {
    console.error("eSewa error:", err);
    res.status(500).json({ msg: "Server error", error: err.message });
  }
});

//  Change Password
router.post("/change-password", auth, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id);

    const isMatch = await bcrypt.compare(oldPassword || "", user.password);
    if (!isMatch)
      return res.status(400).json({ msg: "Incorrect current password" });

    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        msg: "New password is weak. Use uppercase, number, symbol etc.",
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ msg: "Password changed successfully" });
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

//  Get profile (auth protected; returns public fields)
router.get("/profile", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password -pin");
    if (!user) return res.status(404).json({ msg: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

//  Get transaction history (auth protected; newest first)
router.get("/transactions", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("transactions");
    if (!user) return res.status(404).json({ msg: "User not found" });
    const list = [...user.transactions].reverse();
    res.json(list);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get all users (excluding passwords and pins)
router.get("/admin/users", admin, async (req, res) => {
  try {
    const users = await User.find({}, "-password -pin");
    res.json(users);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get specific user details
router.get("/admin/users/:id", admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id, "-password -pin");
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get user transactions
router.get("/admin/users/:id/transactions", admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id, "transactions");
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }
    res.json(user.transactions.reverse());
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get all transactions (across all users)
router.get("/admin/transactions", admin, async (req, res) => {
  try {
    const users = await User.find({}, "name phone transactions");
    const allTransactions = [];
    
    users.forEach(user => {
      user.transactions.forEach(tx => {
        allTransactions.push({
          userId: user._id,
          userName: user.name,
          userPhone: user.phone,
          ...tx.toObject()
        });
      });
    });
    
    // Sort by date (newest first)
    allTransactions.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    res.json(allTransactions);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get user statistics
router.get("/admin/stats", admin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const adminUsers = await User.countDocuments({ isAdmin: true });
    
    // Get recent transactions
    const users = await User.find({}, "transactions");
    let totalTransactions = 0;
    let totalTransactionAmount = 0;
    
    users.forEach(user => {
      totalTransactions += user.transactions.length;
      user.transactions.forEach(tx => {
        totalTransactionAmount += tx.amount;
      });
    });
    
    res.json({
      totalUsers,
      adminUsers,
      totalTransactions,
      totalTransactionAmount
    });
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Create new user
router.post("/admin/users", admin, async (req, res) => {
  try {
    const { name, phone, password, dob, pin, isAdmin = false } = req.body;

    if (!name || !phone || !password || !dob || !pin) {
      return res.status(400).json({ msg: "All fields are required" });
    }

    const age = calculateAge(dob);
    if (age < 18)
      return res.status(400).json({ msg: "Must be 18 years or older" });

    if (!isValidPassword(password)) {
      return res.status(400).json({
        msg: "Password must be 8+ characters, include uppercase, number, and symbol.",
      });
    }

    const existingUser = await User.findOne({ phone });
    if (existingUser)
      return res.status(400).json({ msg: "Phone already registered" });

    const hashedPass = await bcrypt.hash(password, 10);
    const hashedPin = await bcrypt.hash(pin, 10);

    const user = new User({
      name,
      phone,
      password: hashedPass,
      pin: hashedPin,
      dob,
      age,
      isAdmin
    });
    await user.save();

    res.status(201).json({ msg: "User created successfully", userId: user._id });
  } catch (err) {
    res.status(500).json({ msg: "Server error", err });
  }
});

// Admin - Update user
router.put("/admin/users/:id", admin, async (req, res) => {
  try {
    const { name, phone, dob, isAdmin, balance } = req.body;
    const userId = req.params.id;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }

    // Check if phone is being changed and if it's already taken
    if (phone && phone !== user.phone) {
      const existingUser = await User.findOne({ phone });
      if (existingUser) {
        return res.status(400).json({ msg: "Phone already registered" });
      }
    }

    // Update fields
    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (dob) {
      user.dob = dob;
      user.age = calculateAge(dob);
    }
    if (typeof isAdmin === 'boolean') user.isAdmin = isAdmin;
    if (typeof balance === 'number' && balance >= 0) user.balance = balance;

    await user.save();
    res.json({ msg: "User updated successfully" });
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Delete user
router.delete("/admin/users/:id", admin, async (req, res) => {
  try {
    const userId = req.params.id;
    
    // Prevent admin from deleting themselves
    if (userId === req.user.id) {
      return res.status(400).json({ msg: "Cannot delete your own account" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ msg: "User not found" });
    }

    await User.findByIdAndDelete(userId);
    res.json({ msg: "User deleted successfully" });
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

// Admin - Get transaction analytics
router.get("/admin/analytics", admin, async (req, res) => {
  try {
    const users = await User.find({}, "name phone transactions");
    const analytics = {
      transactionsByType: {},
      transactionsByMonth: {},
      userTransactionCounts: [],
      totalVolume: 0
    };

    users.forEach(user => {
      let userTxCount = 0;
      let userTxAmount = 0;

      user.transactions.forEach(tx => {
        // Count by type
        analytics.transactionsByType[tx.type] = (analytics.transactionsByType[tx.type] || 0) + 1;
        
        // Count by month
        const month = new Date(tx.date).toISOString().slice(0, 7);
        analytics.transactionsByMonth[month] = (analytics.transactionsByMonth[month] || 0) + tx.amount;
        
        // User stats
        userTxCount++;
        userTxAmount += tx.amount;
        analytics.totalVolume += tx.amount;
      });

      if (userTxCount > 0) {
        analytics.userTransactionCounts.push({
          userId: user._id,
          name: user.name,
          phone: user.phone,
          transactionCount: userTxCount,
          totalAmount: userTxAmount
        });
      }
    });

    // Sort users by transaction count
    analytics.userTransactionCounts.sort((a, b) => b.transactionCount - a.transactionCount);

    res.json(analytics);
  } catch (err) {
    res.status(500).json({ msg: "Server error" });
  }
});

module.exports = router;
