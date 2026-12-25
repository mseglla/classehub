// Retired with public signup. Old clients must never trigger SMTP or validate a PIN here.
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ error: "FAMILY_SIGNUP_CLOSED" });
};
