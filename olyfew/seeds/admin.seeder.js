const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const dotenv = require("dotenv");

dotenv.config();

class AdminSeeder {
  constructor() {
    this.db = null;
  }

  async connect() {
    try {
      this.db = await mongoose.connect(process.env.MONGODB_URI);
      console.log("✅ MongoDB connected successfully");
      return true;
    } catch (error) {
      console.error("❌ MongoDB connection error:", error);
      return false;
    }
  }

  async createAdminUser(adminData) {
    try {
      // Check if admin already exists
      const existingAdmin = await User.findOne({ phone: adminData.phone });
      if (existingAdmin) {
        console.log(`⚠️  Admin user with phone ${adminData.phone} already exists`);
        return existingAdmin;
      }

      // Hash password and PIN
      const hashedPassword = await bcrypt.hash(adminData.password, 10);
      const hashedPin = await bcrypt.hash(adminData.pin, 10);

      // Create admin user
      const adminUser = new User({
        name: adminData.name,
        dob: adminData.dob,
        age: adminData.age,
        phone: adminData.phone,
        password: hashedPassword,
        pin: hashedPin,
        balance: adminData.balance || 1000000,
        isAdmin: true,
        createdAt: new Date()
      });

      const savedUser = await adminUser.save();
      console.log(`✅ Admin user created successfully!`);
      console.log(`   Name: ${savedUser.name}`);
      console.log(`   Phone: ${savedUser.phone}`);
      console.log(`   Role: ${savedUser.isAdmin ? 'Administrator' : 'User'}`);
      
      return savedUser;
    } catch (error) {
      console.error("❌ Error creating admin user:", error);
      throw error;
    }
  }

  async createMultipleAdmins(admins) {
    const createdAdmins = [];
    
    for (const adminData of admins) {
      try {
        const admin = await this.createAdminUser(adminData);
        createdAdmins.push(admin);
      } catch (error) {
        console.error(`❌ Failed to create admin ${adminData.name}:`, error.message);
      }
    }
    
    return createdAdmins;
  }

  async seedDefaultAdmins() {
    const defaultAdmins = [
      {
        name: "System Administrator",
        dob: new Date("1985-06-15"),
        age: 38,
        phone: "9876543210",
        password: "AdminPass123!",
        pin: "1234",
        balance: 1000000
      },
      {
        name: "Finance Manager",
        dob: new Date("1990-03-22"),
        age: 33,
        phone: "9876543211",
        password: "FinancePass456@",
        pin: "5678",
        balance: 500000
      }
    ];

    console.log("🌱 Seeding default admin users...");
    const admins = await this.createMultipleAdmins(defaultAdmins);
    console.log(`✅ Seeding completed. Created ${admins.length} admin users.`);
    return admins;
  }

  async listAdmins() {
    try {
      const admins = await User.find({ isAdmin: true });
      console.log("📋 Admin users in database:");
      admins.forEach((admin, index) => {
        console.log(`   ${index + 1}. ${admin.name} (${admin.phone}) - ${admin.isAdmin ? 'Admin' : 'User'}`);
      });
      return admins;
    } catch (error) {
      console.error("❌ Error listing admin users:", error);
      throw error;
    }
  }

  async deleteAdmin(phone) {
    try {
      const result = await User.deleteOne({ phone, isAdmin: true });
      if (result.deletedCount > 0) {
        console.log(`✅ Admin user with phone ${phone} deleted successfully`);
        return true;
      } else {
        console.log(`⚠️  No admin user found with phone ${phone}`);
        return false;
      }
    } catch (error) {
      console.error("❌ Error deleting admin user:", error);
      throw error;
    }
  }

  async disconnect() {
    if (this.db) {
      await mongoose.connection.close();
      console.log("🔒 MongoDB connection closed");
    }
  }
}

// CLI execution
async function run() {
  const seeder = new AdminSeeder();
  
  try {
    // Connect to database
    const connected = await seeder.connect();
    if (!connected) {
      process.exit(1);
    }

    // Get command from arguments
    const command = process.argv[2];
    
    switch (command) {
      case 'seed':
        await seeder.seedDefaultAdmins();
        break;
        
      case 'list':
        await seeder.listAdmins();
        break;
        
      case 'create':
        const adminData = {
          name: process.argv[3] || "New Admin",
          dob: new Date(process.argv[4] || "1990-01-01"),
          age: parseInt(process.argv[5] || "30"),
          phone: process.argv[6] || "9876543212",
          password: process.argv[7] || "AdminPass789#",
          pin: process.argv[8] || "9012",
          balance: parseInt(process.argv[9] || "100000")
        };
        await seeder.createAdminUser(adminData);
        break;
        
      case 'delete':
        const phoneToDelete = process.argv[3];
        if (phoneToDelete) {
          await seeder.deleteAdmin(phoneToDelete);
        } else {
          console.log("❌ Please provide a phone number to delete");
        }
        break;
        
      default:
        console.log("📋 Admin Seeder Commands:");
        console.log("   node admin.seeder.js seed     - Create default admin users");
        console.log("   node admin.seeder.js list     - List all admin users");
        console.log("   node admin.seeder.js create [name] [dob] [age] [phone] [password] [pin] [balance] - Create custom admin");
        console.log("   node admin.seeder.js delete [phone] - Delete admin by phone");
        console.log("\n📝 Examples:");
        console.log("   node admin.seeder.js create 'John Doe' '1985-06-15' 38 '9876543213' 'MyPass123!' '4321' 500000");
        console.log("   node admin.seeder.js delete '9876543210'");
    }
    
  } catch (error) {
    console.error("❌ Seeder error:", error);
  } finally {
    await seeder.disconnect();
    process.exit(0);
  }
}

// Run if called directly
if (require.main === module) {
  run();
}

module.exports = AdminSeeder;