const express = require("express");
const app = express();
const path = require("path");
const pool = require("./db");
const linksRoute = require("./routes/links");
const cors = require("cors");
require("dotenv").config();
const expressLayouts = require("express-ejs-layouts");

const startTime = Date.now();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files
app.use(express.static("public"));

// EJS setup
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(expressLayouts);
app.set("layout", "layout");

// Health check - IMPORTANT: Must return 200 with ok: true
app.get("/healthz", (req, res) => {
    const uptime = Math.floor((Date.now() - startTime) / 1000);
    res.status(200).json({ 
        ok: true, 
        version: "1.0",
        uptime: `${uptime}s`,
        timestamp: new Date().toISOString()
    });
});

// Dashboard UI - with search/filter support
app.get("/", async (req, res) => {
    try {
        const { search } = req.query;
        let query = "SELECT * FROM links";
        let params = [];

        if (search) {
            query += " WHERE code ILIKE $1 OR long_url ILIKE $1";
            params.push(`%${search}%`);
        }

        query += " ORDER BY created_at DESC";

        const result = await pool.query(query, params);
        res.render("dashboard", { 
            links: result.rows, 
            search: search || '',
            baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT}`
        });
    } catch (err) {
        console.error(err);
        res.status(500).render("error", { message: "Failed to load links" });
    }
});

// Stats page UI
app.get("/code/:code", async (req, res) => {
    try {
        const { code } = req.params;
        const result = await pool.query("SELECT * FROM links WHERE code = $1", [code]);

        if (result.rows.length === 0) {
            return res.status(404).render("error", { message: "Link not found" });
        }

        res.render("stats", { 
            link: result.rows[0],
            baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT}`
        });
    } catch (err) {
        console.error(err);
        res.status(500).render("error", { message: "Server error" });
    }
});

// API routes
app.use("/api/links", linksRoute);

// Redirect - MUST be last to avoid catching other routes
app.get("/:code", async (req, res) => {
    try {
        const { code } = req.params;

        // Validate code format
        if (!/^[A-Za-z0-9]{6,8}$/.test(code)) {
            return res.status(404).send("Invalid code format");
        }

        const result = await pool.query("SELECT * FROM links WHERE code = $1", [code]);

        if (result.rows.length === 0) {
            return res.status(404).send("Link not found");
        }

        const link = result.rows[0];

        // Increment click count and update last clicked
        await pool.query(
            "UPDATE links SET clicks = clicks + 1, last_clicked = NOW() WHERE code = $1",
            [code]
        );

        // IMPORTANT: HTTP 302 redirect as specified
        res.redirect(302, link.long_url);
    } catch (err) {
        console.error(err);
        res.status(500).send("Server error");
    }
});

// 404 handler
app.use((req, res) => {
    res.status(404).render("error", { message: "Page not found" });
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(` Server running on port ${PORT}`);
    console.log(` Base URL: ${process.env.BASE_URL || `http://localhost:${PORT}`}`);
});