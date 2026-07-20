const Anthropic = require("@anthropic-ai/sdk");

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const META_TOKEN = process.env.META_ACCESS_TOKEN;
const META_API = "https://graph.facebook.com/v20.0";

// ─── META API HELPERS ───────────────────────────────────
async function metaGet(path, params = {}) {
  const qs = new URLSearchParams({ access_token: META_TOKEN, ...params });
  const r = await fetch(`${META_API}/${path}?${qs}`);
  const data = await r.json();
  if (data.error) throw new Error(data.error.message);
  return data;
}

async function getAdAccounts() {
  const data = await metaGet("me/adaccounts", {
    fields: "id,name,account_status,currency,amount_spent,balance"
  });
  return data.data || [];
}

async function getCampaigns(accId) {
  const id = accId.startsWith("act_") ? accId : `act_${accId}`;
  const data = await metaGet(`${id}/campaigns`, {
    fields: "id,name,status,objective,daily_budget,lifetime_budget,spend_cap",
    limit: 100
  });
  return data.data || [];
}

async function getCampaignInsights(campId) {
  try {
    const data = await metaGet(`${campId}/insights`, {
      fields: "spend,impressions,reach,clicks,ctr,cpc,cpp,frequency,actions,cost_per_action_type",
      date_preset: "last_7d"
    });
    return data.data?.[0] || {};
  } catch { return {}; }
}

async function getAccountInsights(accId) {
  try {
    const id = accId.startsWith("act_") ? accId : `act_${accId}`;
    const data = await metaGet(`${id}/insights`, {
      fields: "spend,impressions,reach,clicks,ctr,frequency,actions,cost_per_action_type",
      date_preset: "last_7d"
    });
    return data.data?.[0] || {};
  } catch { return {}; }
}

// ─── CLAUDE ANALYSIS ────────────────────────────────────
async function analyzeWithClaude(prompt) {
  const r = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1000,
    messages: [{ role: "user", content: prompt }]
  });
  return r.content.filter(b => b.type === "text").map(b => b.text).join("\n");
}

function extractCPL(insights) {
  const actions = insights.cost_per_action_type || [];
  const lead = actions.find(a =>
    a.action_type === "lead" ||
    a.action_type === "onsite_conversion.lead_grouped" ||
    a.action_type === "offsite_conversion.fb_pixel_lead"
  );
  return lead ? parseFloat(lead.value).toFixed(2) : null;
}

function extractLeads(insights) {
  const actions = insights.actions || [];
  const lead = actions.find(a =>
    a.action_type === "lead" ||
    a.action_type === "onsite_conversion.lead_grouped" ||
    a.action_type === "offsite_conversion.fb_pixel_lead"
  );
  return lead ? parseInt(lead.value) : 0;
}

// ─── MAIN HANDLER ───────────────────────────────────────
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Dashboard-Key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const dashKey = req.headers["x-dashboard-key"];
  if (!dashKey || dashKey !== process.env.DASHBOARD_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { action, accId, campId, campName, accIds } = req.body || {};

  try {
    switch (action) {

      case "get_accounts": {
        const accounts = await getAdAccounts();
        return res.json({ accounts });
      }

      case "get_campaigns": {
        const camps = await getCampaigns(accId);
        const withInsights = await Promise.all(camps.map(async (c) => {
          const ins = await getCampaignInsights(c.id);
          const cpl = extractCPL(ins);
          const leads = extractLeads(ins);
          const freq = ins.frequency ? parseFloat(ins.frequency).toFixed(1) : null;
          const budgetPct = ins.spend && c.daily_budget
            ? Math.round((parseFloat(ins.spend) / (parseFloat(c.daily_budget) / 100)) * 100)
            : null;
          return {
            id: c.id,
            name: c.name,
            status: c.status,
            objective: c.objective,
            spend: ins.spend ? parseFloat(ins.spend).toFixed(2) : "0",
            impressions: ins.impressions || "0",
            reach: ins.reach || "0",
            clicks: ins.clicks || "0",
            ctr: ins.ctr ? parseFloat(ins.ctr).toFixed(2) : "0",
            cpc: ins.cpc ? parseFloat(ins.cpc).toFixed(2) : null,
            cpl,
            leads,
            frequency: freq,
            budgetPct,
            daily_budget: c.daily_budget ? (parseFloat(c.daily_budget) / 100).toFixed(2) : null,
          };
        }));
        return res.json({ campaigns: withInsights });
      }

      case "analyze_campaign": {
        const ins = await getCampaignInsights(campId);
        const cpl = extractCPL(ins);
        const leads = extractLeads(ins);
        const prompt = `Sos un experto en Meta Ads para el mercado inmobiliario de LATAM.
Analizá esta campaña y dá un diagnóstico en 3 oraciones en español:
- Nombre: ${campName}
- Estado: ${req.body.status}
- Objetivo: ${req.body.objective}
- Gasto últimos 7 días: $${ins.spend || 0}
- Alcance: ${ins.reach || 0}
- CTR: ${ins.ctr || 0}%
- Frecuencia: ${ins.frequency || "N/A"}
- CPL: ${cpl ? "$" + cpl : "Sin conversiones"}
- Leads generados: ${leads}

Sé directo y accionable. Indicá qué está funcionando, cuál es el problema principal y la acción más importante a tomar esta semana.`;
        const analysis = await analyzeWithClaude(prompt);
        return res.json({ analysis });
      }

      case "compare_clients": {
        const accounts = await getAdAccounts();
        const rows = await Promise.all(accounts.map(async (acc) => {
          const [camps, ins] = await Promise.all([
            getCampaigns(acc.id),
            getAccountInsights(acc.id)
          ]);
          const activeCamps = camps.filter(c => c.status === "ACTIVE").length;
          const cpl = extractCPL(ins);
          const freq = ins.frequency ? parseFloat(ins.frequency) : 0;
          const alerts = [];
          if (freq >= 4) alerts.push("Frecuencia alta (" + freq.toFixed(1) + ")");
          if (!ins.spend || parseFloat(ins.spend) === 0) alerts.push("Sin gasto esta semana");
          return {
            id: acc.id,
            name: acc.name || "Cuenta " + acc.id.slice(-4),
            currency: acc.currency,
            activeCamps,
            spend: ins.spend ? parseFloat(ins.spend).toFixed(2) : "0",
            cpl: cpl || null,
            frequency: freq.toFixed(1),
            alerts_count: alerts.length,
            alert_desc: alerts.join(", ")
          };
        }));
        return res.json({ rows });
      }

      case "weekly_report": {
        const accounts = await getAdAccounts();
        const summaries = await Promise.all(accounts.map(async (acc) => {
          const [camps, ins] = await Promise.all([
            getCampaigns(acc.id),
            getAccountInsights(acc.id)
          ]);
          const active = camps.filter(c => c.status === "ACTIVE").length;
          const leads = extractLeads(ins);
          const cpl = extractCPL(ins);
          return `Cliente: ${acc.name || acc.id}
- Campañas activas: ${active}
- Gasto semana: $${ins.spend || 0}
- Leads: ${leads}
- CPL: ${cpl ? "$" + cpl : "Sin datos"}
- CTR: ${ins.ctr ? parseFloat(ins.ctr).toFixed(2) + "%" : "N/A"}
- Frecuencia: ${ins.frequency ? parseFloat(ins.frequency).toFixed(1) : "N/A"}`;
        }));

        const prompt = `Sos el experto en Meta Ads de Sifer, una agencia PropTech LATAM.
Generá un reporte ejecutivo semanal en español para Felipe (Marketing Manager) con estos datos:

${summaries.join("\n\n")}

Para cada cliente incluí:
1. Estado general (🟢 Bien / 🟡 Atención / 🔴 Urgente)
2. Métricas clave
3. Principal alerta o problema
4. 2 acciones concretas para esta semana

Sé directo y práctico. Formato claro con secciones por cliente.`;

        const report = await analyzeWithClaude(prompt);
        return res.json({ report });
      }

      default:
        return res.status(400).json({ error: "Invalid action" });
    }
  } catch (err) {
    console.error("Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
};
