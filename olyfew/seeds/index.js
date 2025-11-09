const AdminSeeder = require('./admin.seeder');

async function runAllSeeds() {
  console.log("🌱 Starting all seeds...");
  
  const adminSeeder = new AdminSeeder();
  
  try {
    // Connect to database
    const connected = await adminSeeder.connect();
    if (!connected) {
      throw new Error("Failed to connect to database");
    }
    
    // Run admin seeder
    await adminSeeder.seedDefaultAdmins();
    
    console.log("✅ All seeds completed successfully!");
  } catch (error) {
    console.error("❌ Error running seeds:", error);
  } finally {
    await adminSeeder.disconnect();
  }
}

// Run if called directly
if (require.main === module) {
  runAllSeeds();
}

module.exports = {
  AdminSeeder,
  runAllSeeds
};