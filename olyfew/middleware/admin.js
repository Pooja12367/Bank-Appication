const jwt = require("jsonwebtoken");
const User = require("../models/User");

function admin(req, res, next) {
  const tokenHeader = req.header("Authorization");
  if (!tokenHeader)
    return res.status(401).json({ msg: "No token, access denied." });

  try {
    const token = tokenHeader.replace("Bearer ", "");
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    
    // Check if user is admin
    User.findById(req.user.id)
      .then(user => {
        if (!user || !user.isAdmin) {
          return res.status(403).json({ msg: "Access denied. Admins only." });
        }
        next();
      })
      .catch(err => {
        return res.status(500).json({ msg: "Server error" });
      });
  } catch {
    res.status(400).json({ msg: "Invalid token." });
  }
}

module.exports = admin;