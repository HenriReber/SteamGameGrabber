document.getElementById("txt-de").onclick = () => run("txt", "de");
document.getElementById("txt-en").onclick = () => run("txt", "en");

document.getElementById("csv-de").onclick = () => run("csv", "de");
document.getElementById("csv-en").onclick = () => run("csv", "en");

async function run(format, lang) {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    const result = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeGames,
    });

    const games = result[0].result;

    if (!games || games.length === 0) {
      alert("No games found on this page.");
      return;
    }

    await exportGames(games, format, lang);
  } catch (error) {
    console.error(error);
    alert("Export failed. Check the extension console.");
  }
}

function scrapeGames() {
  const rows = document.querySelectorAll(".mtoll770TDI-.Panel");

  const removeLabels = (text) =>
    text
      .replace(/INSGESAMT GESPIELT/gi, "")
      .replace(/ZULETZT GESPIELT/gi, "")
      .replace(/TOTAL PLAYED/gi, "")
      .replace(/LAST PLAYED/gi, "")
      .replace(/\r?\n|\r/g, " ")
      .trim();

  return Array.from(rows).map((row) => {
    const link =
      row.querySelector('.UpqjtP0-VK0- a[href*="/app/"]')?.href ?? "";

    const appId = link.match(/app\/(\d+)/)?.[1] ?? "N/A";

    return {
      appId,
      title: removeLabels(row.querySelector(".Kj0mLm4b2zY-")?.innerText ?? "0"),
      playtime: removeLabels(
        row.querySelector(".ANL1vYNAS6E-")?.innerText ?? "0",
      ),
      achievements: removeLabels(
        row.querySelector(".FwfGO0sl0JA-")?.innerText ?? "0",
      ).replace(/\//g, "|"),
      lastPlayed: removeLabels(
        row.querySelector("._09Z65-SltXY-")?.innerText ?? "0",
      ),
    };
  });
}

async function getSteamRating(appId) {
  if (!appId || appId === "N/A") return "N/A";

  try {
    const response = await fetch(
      `https://store.steampowered.com/appreviews/${appId}?json=1&language=all&purchase_type=all`,
    );

    const data = await response.json();
    return data.query_summary?.review_score_desc ?? "N/A";
  } catch {
    return "N/A";
  }
}

async function exportGames(games, format, lang) {
  const output = [];
  const colWidths = [15, 40, 25, 20, 25, 25];

  const pad = (text, width) => String(text).padEnd(width, " ");

  const headers =
    lang === "de"
      ? [
          "App ID",
          "Titel",
          "Insgesamt gespielt",
          "Achievements",
          "Zuletzt gespielt",
          "Steam Bewertung",
        ]
      : [
          "App ID",
          "Title",
          "Total playtime",
          "Achievements",
          "Last played",
          "Steam rating",
        ];

  const ratings = await Promise.all(
    games.map((game) => getSteamRating(game.appId)),
  );

  if (format === "csv") {
    output.push(headers.join(";"));
  } else {
    output.push(
      headers.map((header, index) => pad(header, colWidths[index])).join("\t"),
    );
  }

  games.forEach((game, index) => {
    const steamRating = ratings[index];

    if (format === "csv") {
      output.push(
        [
          game.appId,
          game.title,
          game.playtime,
          game.achievements,
          game.lastPlayed,
          steamRating,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(";"),
      );
    } else {
      output.push(
        [
          pad(game.appId, colWidths[0]),
          pad(game.title, colWidths[1]),
          pad(game.playtime, colWidths[2]),
          pad(game.achievements, colWidths[3]),
          pad(game.lastPlayed, colWidths[4]),
          pad(steamRating, colWidths[5]),
        ].join("\t"),
      );
    }
  });

  let text = output.join("\n");

  if (format === "csv") {
    text = "\uFEFF" + text;
  }

  const blob = new Blob([text], {
    type: format === "csv" ? "text/csv;charset=utf-8" : "text/plain",
  });

  const url = URL.createObjectURL(blob);

  await chrome.downloads.download({
    url,
    filename: `games-export-${lang}.${format}`,
  });

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
