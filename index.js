import express from "express";
import cors from "cors";
import puppeteer from "puppeteer";

const app = express();
const PORT = process.env.PORT || 10000;

/**
 * SAFE SETTINGS (10k / day spread)
 */
const BATCH_SIZE = 3;          // ek time me kitne pages
const MIN_DELAY = 8000;        // batch ke baad min delay
const MAX_DELAY = 12000;       // batch ke baad max delay

const delay = ms => new Promise(res => setTimeout(res, ms));

/**
 * MIDDLEWARE
 */
app.use(cors());
app.use(express.json());

/**
 * ROOT CHECK
 */
app.get("/", (req, res) => {
  res.send("✅ IG Post/Reel Checker Backend Running");
});

/**
 * CHECK SINGLE POST / REEL
 */
async function checkInstagram(page, url) {
  try {
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    // human-like wait
    await delay(3000 + Math.random() * 3000);

    const status = await page.evaluate(() => {
      const text = document.body.innerText.toLowerCase();

      // ❌ REMOVED / DEAD
      if (
        text.includes("sorry, this page isn't available") ||
        text.includes("this page isn't available") ||
        text.includes("page not found") ||
        text.includes("post isn't available") ||
        text.includes("the link you followed may be broken")
      ) {
        return "Removed ❌";
      }

      // 🔒 PRIVATE POST
      if (text.includes("this account is private")) {
        return "Private 🔒";
      }

      // ✅ ACTIVE POST / REEL
      if (
        document.querySelector("article") &&
        document.querySelector("time")
      ) {
        return "Active ✅";
      }

      // fallback
      return "Active";
    });

    return status;
  } catch (err) {
    return "Failed ❌";
  }
}

/**
 * API ENDPOINT
 */
app.post("/api/check", async (req, res) => {
  const { urls } = req.body;

  if (!Array.isArray(urls)) {
    return res.status(400).json({ error: "urls must be an array" });
  }

  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox"],
  });

  const results = [];

  try {
    for (let i = 0; i < urls.length; i += BATCH_SIZE) {
      const batch = urls.slice(i, i + BATCH_SIZE);

      const pages = await Promise.all(
        batch.map(async () => {
          const page = await browser.newPage();
          await page.setUserAgent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"
          );
          return page;
        })
      );

      const batchResults = await Promise.all(
        pages.map((page, index) =>
          checkInstagram(page, batch[index])
        )
      );

      // close pages
      await Promise.all(pages.map(p => p.close()));

      // save results
      batch.forEach((url, index) => {
        results.push({
          url,
          status: batchResults[index],
          checkedAt: new Date().toLocaleString(),
        });
      });

      // SAFE DELAY BETWEEN BATCHES
      await delay(
        MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY)
      );
    }

    res.json(results);
  } catch (err) {
    res.status(500).json({ error: "Processing failed" });
  } finally {
    await browser.close();
  }
});

/**
 * START SERVER
 */
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
