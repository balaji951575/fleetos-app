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

  if (!name || !phone) {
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

  const resendSend = async (payload) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) {
      console.error("Resend email error:", result);
      throw new Error(result.message || "Email delivery request failed.");
    }
    return result;
  };

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: "Enquiry database is not configured yet." });
  }

  let enquiryId;
  try {
    const saveResponse = await fetch(supabaseUrl.replace(/\/$/, "") + "/functions/v1/website-enquiry", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin || "https://balusolutions.in",
        "x-forwarded-for": req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "unknown",
        apikey: supabaseKey,
        Authorization: "Bearer " + supabaseKey
      },
      body: JSON.stringify({
        name, company, phone, email, fleet_size: fleetSize, plan, message,
        website: clean(body.website, 200)
      })
    });
    const saved = await saveResponse.json();
    if (!saveResponse.ok || !saved.ok) {
      console.error("Website enquiry save failed:", saved);
      return res.status(saveResponse.status || 502).json({ error: saved.error || "We couldn't save your enquiry. Please try again." });
    }
    enquiryId = saved.id;
  } catch (saveError) {
    console.error("Website enquiry database request failed:", saveError);
    return res.status(502).json({ error: "We couldn't save your enquiry right now. Please try again." });
  }

  try {
    // Admin notification is sent first; a customer acknowledgement must never
    // prevent the business from receiving the original enquiry.
    const adminEmail = await resendSend({
      from: "Balu Solutions Website <website@alerts.balusolutions.in>",
      to: ["care@balusolutions.in"],
      ...(email ? { reply_to: email } : {}),
      subject: "New website enquiry" + (company ? " — " + company : ""),
      html,
      text
    });

    let customerAcknowledgementSent = false;
    if (email) {
      try {
        const customerHtml = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17211b;line-height:1.6">
          <div style="max-width:600px;margin:auto;padding:24px">
            <div style="font-size:22px;font-weight:700;color:#087a50">Balu Solutions</div>
            <h2>Thank you for contacting us, ${safe(name)}.</h2>
            <p>We have received your enquiry about FleetOS. Our team will review your requirements and get back to you shortly.</p>
            <div style="background:#f1f7f3;border-radius:12px;padding:16px;margin:20px 0">
              <strong>Your enquiry summary</strong>
              <p style="margin:8px 0">Company: ${safe(company || "Not provided")}<br>
              Fleet size: ${safe(fleetSize || "Not provided")}<br>
              Interested plan: ${safe(plan || "Not sure yet")}</p>
            </div>
            <p>If you need to add anything, simply reply to this email or contact us at <a href="mailto:care@balusolutions.in">care@balusolutions.in</a>.</p>
            <p>Regards,<br><strong>Balu Solutions Team</strong><br><a href="https://balusolutions.in">balusolutions.in</a></p>
          </div>
        </body></html>`;
        const customerText = `Hi ${name},

Thank you for contacting Balu Solutions. We have received your FleetOS enquiry and our team will review your requirements and get back to you shortly.

Enquiry summary:
Company: ${company || "Not provided"}
Fleet size: ${fleetSize || "Not provided"}
Interested plan: ${plan || "Not sure yet"}

If you need to add anything, reply to this email or contact care@balusolutions.in.

Regards,
Balu Solutions Team
https://balusolutions.in`;
        await resendSend({
          from: "Balu Solutions <website@alerts.balusolutions.in>",
          to: [email],
          reply_to: "care@balusolutions.in",
          subject: "We received your FleetOS enquiry",
          html: customerHtml,
          text: customerText
        });
        customerAcknowledgementSent = true;
      } catch (ackError) {
        // Preserve the successfully delivered admin enquiry; log the failed
        // acknowledgement separately for diagnosis without exposing details.
        console.error("Customer acknowledgement failed:", ackError);
      }
    }

    return res.status(200).json({
      ok: true,
      id: enquiryId,
      adminNotificationSent: true,
      customerAcknowledgementSent
    });
  } catch (error) {
    // The lead is already safely stored in Supabase. Do not ask the visitor to
    // submit again (which would create duplicates) if email delivery is delayed.
    console.error("Contact form email notification error:", error);
    return res.status(200).json({
      ok: true,
      id: enquiryId,
      adminNotificationSent: false,
      customerAcknowledgementSent: false
    });
  }
}
