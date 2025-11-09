if (!localStorage.getItem("token")) window.location.href = "index.html";

const balanceCard = document.getElementById("balanceAmount");
const profileBox = document.getElementById("profileBox");
const txBody = document.getElementById("txBody");

function logout() {
  localStorage.clear();
  window.location.href = "index.html";
}

function formatNPR(n) {
  return "रु " + Number(n || 0).toLocaleString("en-IN");
}

// Close profile dropdown
function closeDropdown() {
  const dropdown = document.getElementById("profileDropdown");
  if (dropdown) {
    dropdown.classList.remove("show");
  }
}

// Show specific section
function showSection(sectionId) {
  // Hide all sections first
  const sections = ['dashboard', 'profile', 'deposit', 'withdraw', 'transfer', 'topup', 'esewa', 'password', 'transactions'];
  sections.forEach(id => {
    const element = document.getElementById(id + 'Section');
    if (element) element.style.display = 'none';
  });
  
  // Show the requested section
  const targetSection = document.getElementById(sectionId + 'Section');
  if (targetSection) {
    targetSection.style.display = 'block';
    // Scroll to the section
    targetSection.scrollIntoView({ behavior: 'smooth' });
  } else if (sectionId === 'dashboard') {
    // Show dashboard main content
    document.getElementById('dashboardSection').style.display = 'block';
  }
  
  // Update active sidebar item
  updateActiveSidebar(sectionId);
  
  // Close mobile sidebar after selection
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar && overlay) {
    sidebar.classList.remove('active');
    overlay.classList.remove('active');
  }
  
  // Close profile dropdown
  closeDropdown();
}

// Update active sidebar item (defined in HTML)
function updateActiveSidebar(sectionId) {
  // Remove active class from all items
  document.querySelectorAll('.sidebar-menu a').forEach(item => {
    item.classList.remove('active');
  });
  
  // Add active class to the current section
  const activeItem = document.querySelector(`.sidebar-menu a[href="#"][onclick*="'${sectionId}'"]`);
  if (activeItem) {
    activeItem.classList.add('active');
  }
  
  // Special case for dashboard
  if (sectionId === 'dashboard') {
    const dashboardItem = document.querySelector(`.sidebar-menu a[href="#"][onclick*="'dashboard'"]`);
    if (dashboardItem) {
      dashboardItem.classList.add('active');
    }
  }
}

async function loadBalance() {
  try {
    const data = await apiRequest("/balance");
    balanceCard.textContent = formatNPR(data.balance);
    document.getElementById("lastUpdated").textContent = new Date().toLocaleTimeString();
  } catch (_) {
    balanceCard.textContent = "—";
    document.getElementById("lastUpdated").textContent = "N/A";
  }
}

async function loadProfile() {
  try {
    // Try to get user data from localStorage first
    const userData = localStorage.getItem("userData");
    if (userData) {
      try {
        const p = JSON.parse(userData);
        profileBox.innerHTML = `
          <div><strong>Name:</strong> ${p.name}</div>
          <div><strong>Phone:</strong> ${p.phone}</div>
          <div><strong>DOB:</strong> ${new Date(p.dob).toLocaleDateString()}</div>
          <div><strong>Age:</strong> ${p.age}</div>
          <div><strong>Joined:</strong> ${new Date(
            p.createdAt
          ).toLocaleDateString()}</div>
        `;
        // Update the data in background
        updateProfileData();
        return;
      } catch (parseErr) {
        console.warn("Failed to parse stored user data:", parseErr);
      }
    }
    
    // If no stored data or parsing failed, fetch from API
    const p = await apiRequest("/profile");
    profileBox.innerHTML = `
      <div><strong>Name:</strong> ${p.name}</div>
      <div><strong>Phone:</strong> ${p.phone}</div>
      <div><strong>DOB:</strong> ${new Date(p.dob).toLocaleDateString()}</div>
      <div><strong>Age:</strong> ${p.age}</div>
      <div><strong>Joined:</strong> ${new Date(
        p.createdAt
      ).toLocaleDateString()}</div>
    `;
  } catch (err) {
    profileBox.textContent = err.message;
  }
}

// Background function to update profile data
async function updateProfileData() {
  try {
    const p = await apiRequest("/profile");
    const userData = {
      name: p.name,
      phone: p.phone,
      dob: p.dob,
      age: p.age,
      createdAt: p.createdAt
    };
    localStorage.setItem("userData", JSON.stringify(userData));
    
    // Update header profile info
    const firstLetter = p.name.charAt(0).toUpperCase();
    document.getElementById("profileAvatar").textContent = firstLetter;
    document.getElementById("profileName").textContent = p.name;
    document.getElementById("dropdownName").textContent = p.name;
    document.getElementById("dropdownPhone").textContent = p.phone;
  } catch (err) {
    console.warn("Could not update profile data:", err);
  }
}

function renderTxRow(tx) {
  const badgeClass =
    tx.type === "transfer-in"
      ? "badge in"
      : tx.type === "transfer-out" || tx.type === "withdraw"
      ? "badge out"
      : "badge other";
  const prettyType = tx.type.replace("-", " ");
  return `<tr>
    <td>${new Date(tx.date).toLocaleString()}</td>
    <td><span class="${badgeClass}">${prettyType.toUpperCase()}</span></td>
    <td>${tx.details || "-"}</td>
    <td>${formatNPR(tx.amount)}</td>
    <td>${
      typeof tx.balanceAfter === "number" ? formatNPR(tx.balanceAfter) : "-"
    }</td>
  </tr>`;
}

// Calculate transaction summary
function calculateTransactionSummary(transactions) {
  let depositCount = 0;
  let withdrawalCount = 0;
  let transferCount = 0;
  
  transactions.forEach(tx => {
    switch(tx.type) {
      case 'deposit':
        depositCount++;
        break;
      case 'withdraw':
        withdrawalCount++;
        break;
      case 'transfer-in':
      case 'transfer-out':
        transferCount++;
        break;
    }
  });
  
  document.getElementById("depositCount").textContent = depositCount;
  document.getElementById("withdrawalCount").textContent = withdrawalCount;
  document.getElementById("transferCount").textContent = transferCount;
}

async function loadTransactions() {
  try {
    const list = await apiRequest("/transactions");
    if (!Array.isArray(list) || !list.length) {
      txBody.innerHTML = `<tr><td colspan="5">No transactions yet.</td></tr>`;
      calculateTransactionSummary([]);
      return;
    }
    
    // Show only the 10 most recent transactions
    const recentTransactions = list.slice(0, 10);
    txBody.innerHTML = recentTransactions.map(renderTxRow).join("");
    
    // Calculate and display summary
    calculateTransactionSummary(list);
  } catch (err) {
    txBody.innerHTML = `<tr><td colspan="5" class="error">${err.message}</td></tr>`;
    calculateTransactionSummary([]);
  }
}

/** Actions */

// Deposit
async function depositMoney() {
  const amount = parseFloat(document.getElementById("depositAmount").value);
  const msg = document.getElementById("depositMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (isNaN(amount) || amount < 10 || amount > 50000) {
    msg.textContent = "Deposit must be between ₹10–50,000";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/deposit", "POST", { amount });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("depositAmount").value = "";
    await loadBalance();
    await loadTransactions();
    // Hide the section after successful operation
    document.getElementById("depositSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

// Withdraw
async function withdrawMoney() {
  const amount = parseFloat(document.getElementById("withdrawAmount").value);
  const pin = document.getElementById("withdrawPin").value;
  const msg = document.getElementById("withdrawMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (isNaN(amount) || amount < 10 || amount > 25000) {
    msg.textContent = "Withdraw must be between ₹10–25,000";
    msg.classList.add("error");
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    msg.textContent = "PIN must be 4 digits";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/withdraw", "POST", { amount, pin });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("withdrawAmount").value = "";
    document.getElementById("withdrawPin").value = "";
    await loadBalance();
    await loadTransactions();
    // Hide the section after successful operation
    document.getElementById("withdrawSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

// Transfer
async function transferMoney() {
  const phone = document.getElementById("transferPhone").value.trim();
  const amount = parseFloat(document.getElementById("transferAmount").value);
  const pin = document.getElementById("transferPin").value;
  const bankType = document.getElementById("bankType").value;
  const msg = document.getElementById("transferMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (!/^\d{10}$/.test(phone)) {
    msg.textContent = "Recipient phone must be 10 digits";
    msg.classList.add("error");
    return;
  }
  if (isNaN(amount) || amount < 10 || amount > 25000) {
    msg.textContent = "Amount must be ₹10–25,000";
    msg.classList.add("error");
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    msg.textContent = "PIN must be 4 digits";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/transfer", "POST", {
      phone,
      amount,
      pin,
      bankType,
    });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("transferPhone").value = "";
    document.getElementById("transferAmount").value = "";
    document.getElementById("transferPin").value = "";
    await loadBalance();
    await loadTransactions();
    // Hide the section after successful operation
    document.getElementById("transferSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

// Top-up
async function topupMobile() {
  const phone = document.getElementById("topupPhone").value.trim();
  const amount = parseFloat(document.getElementById("topupAmount").value);
  const pin = document.getElementById("topupPin").value;
  const msg = document.getElementById("topupMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (!/^\d{10}$/.test(phone)) {
    msg.textContent = "Enter a valid 10-digit phone";
    msg.classList.add("error");
    return;
  }
  if (isNaN(amount) || amount < 10) {
    msg.textContent = "Minimum top-up is ₹10";
    msg.classList.add("error");
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    msg.textContent = "PIN must be 4 digits";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/topup", "POST", { phone, amount, pin });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("topupPhone").value = "";
    document.getElementById("topupAmount").value = "";
    document.getElementById("topupPin").value = "";
    await loadBalance();
    await loadTransactions();
    // Hide the section after successful operation
    document.getElementById("topupSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

// eSewa
async function loadEsewa() {
  const id = document.getElementById("esewaId").value.trim();
  const amount = parseFloat(document.getElementById("esewaAmount").value);
  const pin = document.getElementById("esewaPin").value;
  const msg = document.getElementById("esewaMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (!id) {
    msg.textContent = "Enter eSewa ID";
    msg.classList.add("error");
    return;
  }
  if (isNaN(amount) || amount < 10) {
    msg.textContent = "Minimum load is ₹10";
    msg.classList.add("error");
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    msg.textContent = "PIN must be 4 digits";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/esewa", "POST", { id, amount, pin });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("esewaId").value = "";
    document.getElementById("esewaAmount").value = "";
    document.getElementById("esewaPin").value = "";
    await loadBalance();
    await loadTransactions();
    // Hide the section after successful operation
    document.getElementById("esewaSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

// Change password
async function changePassword() {
  const oldPassword = document.getElementById("oldPassword").value;
  const newPassword = document.getElementById("newPassword").value;
  const msg = document.getElementById("changePassMsg");
  msg.textContent = "";
  msg.className = "msg";
  if (!validPassword(newPassword)) {
    msg.textContent =
      "New password must be 8+ chars, include uppercase, number & symbol.";
    msg.classList.add("error");
    return;
  }
  try {
    const data = await apiRequest("/change-password", "POST", {
      oldPassword,
      newPassword,
    });
    msg.textContent = data.msg;
    msg.classList.add("success");
    document.getElementById("oldPassword").value = "";
    document.getElementById("newPassword").value = "";
    // Hide the section after successful operation
    document.getElementById("passwordSection").style.display = "none";
    // Show dashboard
    showSection('dashboard');
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add("error");
  }
}

(async function init() {
  // Show dashboard by default
  showSection('dashboard');
  await loadBalance();
  await loadProfile();
  await loadTransactions();
  
  // Update balance every 30 seconds
  setInterval(loadBalance, 30000);
})();