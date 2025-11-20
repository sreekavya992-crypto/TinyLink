const express = require("express");
const router = express.Router();
const pool = require("../db");
const { nanoid } = require("nanoid");

// Helper function to validate URL
function isValidUrl(string) {
    try {
        const url = new URL(string);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch (_) {
        return false;
    }
}

// Helper function to validate code format
function isValidCode(code) {
    return /^[A-Za-z0-9]{6,8}$/.test(code);
}

// POST /api/links - Create link
router.post("/", async (req, res) => {
    try {
        const { longUrl, code } = req.body;

        // Validate URL is provided
        if (!longUrl) {
            return res.status(400).json({ error: "URL is required" });
        }

        // Validate URL format
        if (!isValidUrl(longUrl)) {
            return res.status(400).json({ error: "Invalid URL format. Must start with http:// or https://" });
        }

        // Generate or use custom code
        let shortCode;
        if (code) {
            // Validate custom code format
            if (!isValidCode(code)) {
                return res.status(400).json({ 
                    error: "Custom code must be 6-8 characters and contain only letters and numbers" 
                });
            }
            shortCode = code;
        } else {
            // Generate random 6-character code
            shortCode = nanoid(6);
        }

        // Check if code already exists - MUST return 409 as per spec
        const exists = await pool.query(
            "SELECT code FROM links WHERE code = $1",
            [shortCode]
        );

        if (exists.rows.length > 0) {
            return res.status(409).json({ 
                error: "Code already exists. Please choose a different code." 
            });
        }

        // Insert new link
        await pool.query(
            "INSERT INTO links (code, long_url, clicks, created_at) VALUES ($1, $2, 0, NOW())",
            [shortCode, longUrl]
        );

        // Return success response
        const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT}`;
        res.status(201).json({
            code: shortCode,
            shortUrl: `${baseUrl}/${shortCode}`,
            longUrl: longUrl,
            clicks: 0,
            createdAt: new Date().toISOString()
        });

    } catch (err) {
        console.error("Error creating link:", err);
        res.status(500).json({ error: "Server error" });
    }
});

// GET /api/links - List all links
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT code, long_url, clicks, last_clicked, created_at FROM links ORDER BY created_at DESC"
        );
        res.json(result.rows);
    } catch (err) {
        console.error("Error fetching links:", err);
        res.status(500).json({ error: "Server error" });
    }
});

// GET /api/links/:code - Get stats for one code
router.get("/:code", async (req, res) => {
    try {
        const { code } = req.params;

        // Validate code format
        if (!isValidCode(code)) {
            return res.status(400).json({ error: "Invalid code format" });
        }

        const result = await pool.query(
            "SELECT code, long_url, clicks, last_clicked, created_at FROM links WHERE code = $1",
            [code]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: "Link not found" });
        }

        res.json(result.rows[0]);
    } catch (err) {
        console.error("Error fetching link stats:", err);
        res.status(500).json({ error: "Server error" });
    }
});

// DELETE /api/links/:code - Delete link
router.delete("/:code", async (req, res) => {
    try {
        const { code } = req.params;

        // Validate code format
        if (!isValidCode(code)) {
            return res.status(400).json({ error: "Invalid code format" });
        }

        // Check if link exists before deleting
        const result = await pool.query(
            "DELETE FROM links WHERE code = $1 RETURNING code",
            [code]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: "Link not found" });
        }

        res.json({ 
            success: true, 
            message: "Link deleted successfully",
            code: code
        });
    } catch (err) {
        console.error("Error deleting link:", err);
        res.status(500).json({ error: "Server error" });
    }
});

module.exports = router;