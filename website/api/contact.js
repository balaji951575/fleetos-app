export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return res.status(403).json({ error: "Request origin not allowed." });
      }
    } catch {
      return res.status(403).json({ error: "Invalid request origin." });
    }
  }

  const body = req.body || {};
  // Quiet honeypot field for basic bot filtering.
  if (typeof body.website === "string" && body.website.trim()) {
    return res.status(200).json({ ok: true });
  }

  const clean = (value, max = 2000) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  const name = clean(body.name, 120);
  const company = clean(body.company, 160);
  const phone = clean(body.phone, 40);
  const email = clean(body.email, 254);
  const fleetSize = clean(body.fleet_size, 60);
  const plan = clean(body.plan, 60);
  const message = clean(body.message, 3000);

  if (!name || !phone || (!email && !phone)) {
    return res.status(400).json({ error: "Please provide your name and mobile number." });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: "Email service is not configured yet." });
  }

  const safe = (value) => value.replace(/[&<>"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  }[char]));
  const rows = [
    ["Name", name], ["Company", company], ["Mobile", phone],
    ["Work email", email], ["Fleet size", fleetSize],
    ["Interested plan", plan], ["Message", message]
  ];
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17211b">
    <h2>New website enquiry</h2>
    <table cellpadding="8" cellspacing="0" border="0" style="border-collapse:collapse">
      ${rows.map(([label, value]) => `<tr><td style="font-weight:bold;vertical-align:top">${safe(label)}</td><td>${safe(value || "—").replace(/\n/g, "<br>")}</td></tr>`).join("")}
    </table>
  </body></html>`;
  const text = "New website enquiry\n\n" + rows.map(([label, value]) => label + ": " + (value || "—")).join("\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: "Balu Solutions Website <website@alerts.balusolutions.in>",
        to: ["care@balusolutions.in"],
        ...(email ? { reply_to: email } : {}),
        subject: "New website enquiry" + (company ? " — " + company : ""),
        html,
        text
      })
    });
    const result = await response.json();
    if (!response.ok) {
      console.error("Resend email error:", result);
      return res.status(502).json({ error: "We couldn't send your enquiry right now. Please email care@balusolutions.in." });
    }
    return res.status(200).json({ ok: true, id: result.id });
  } catch (error) {
    console.error("Contact form error:", error);
    return res.status(502).json({ error: "We couldn't send your enquiry right now. Please try again." });
  }
}
