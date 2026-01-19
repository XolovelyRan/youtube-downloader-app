const express = require("express");
const cors = require("cors");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const multer = require("multer");

const app = express();
app.use(cors());
app.use(express.json());

// 1. Sajikan Frontend React (Folder 'public')
app.use(express.static(path.join(__dirname, "public")));

const upload = multer({ dest: "uploads_temp/" });

// 2. Tentukan Command (Linux vs Windows)
const isWindows = process.platform === "win32";
// Di Render (Linux), kita panggil command global, bukan path file .exe
const YT_DLP_COMMAND = isWindows
  ? path.resolve(__dirname, "yt-dlp.exe")
  : "yt-dlp";
const FFMPEG_COMMAND = isWindows
  ? path.resolve(__dirname, "ffmpeg", "bin", "ffmpeg.exe")
  : "ffmpeg";

console.log(`Running on: ${process.platform}`);

app.post("/convert", upload.single("coverFile"), async (req, res) => {
  const { url, format, timeMode, coverSource } = req.body;
  const customCoverPath = req.file ? req.file.path : null;
  let targetFormat = format || "mp3";

  if (!url) return res.status(400).json({ error: "URL kosong" });

  const downloadDir = path.resolve(__dirname, "downloads");
  if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir);

  // STEP 1: Metadata
  const metadataArgs = ["--js-runtimes", "node", "-j", "--no-playlist", url];
  const metadataProcess = spawn(YT_DLP_COMMAND, metadataArgs);
  let metadataData = "";
  metadataProcess.stdout.on("data", (d) => (metadataData += d.toString()));

  metadataProcess.on("close", (code) => {
    let info = {};
    try {
      if (metadataData) info = JSON.parse(metadataData);
    } catch (e) {}

    const title = info.title || `song_${Date.now()}`;
    const safeTitle = title
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 60);

    const tempFileName = `${safeTitle}_RAW.${targetFormat}`;
    const finalFileName = `${safeTitle}.${targetFormat}`;
    const tempFilePath = path.resolve(downloadDir, tempFileName);
    const finalFilePath = path.resolve(downloadDir, finalFileName);

    if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
    if (fs.existsSync(finalFilePath)) fs.unlinkSync(finalFilePath);

    // STEP 2: Download
    let dlArgs = ["--js-runtimes", "node", "--no-playlist", "-o", tempFilePath];

    if (timeMode === "now") dlArgs.push("--no-mtime");

    if (targetFormat === "mp4") {
      dlArgs.push(
        "-f",
        "bestvideo+bestaudio/best",
        "--merge-output-format",
        "mp4",
      );
    } else {
      dlArgs.push("-x", "--audio-format", targetFormat);
    }

    const useOriginal = coverSource === "original";
    if (useOriginal) {
      dlArgs.push("--embed-thumbnail");
      if (targetFormat !== "mp4") dlArgs.push("--convert-thumbnails", "jpg");
      dlArgs.push("--add-metadata");
    }

    dlArgs.push(url);

    console.log("🚀 Downloading...");
    const downloadProcess = spawn(YT_DLP_COMMAND, dlArgs);

    downloadProcess.on("close", (dlCode) => {
      if (dlCode !== 0)
        return res.status(500).json({ error: "Gagal download." });

      // Logic Merge Cover
      if (useOriginal || targetFormat === "wav" || !customCoverPath) {
        fs.rename(tempFilePath, finalFilePath, () => {
          if (customCoverPath) fs.unlinkSync(customCoverPath);
          res.json({ message: "Sukses", filename: finalFileName });
        });
        return;
      }

      console.log("🎨 Merging Custom Cover...");
      let ffmpegArgs = [];
      if (targetFormat === "mp4") {
        ffmpegArgs = [
          "-i",
          tempFilePath,
          "-i",
          customCoverPath,
          "-map",
          "0",
          "-map",
          "1",
          "-c",
          "copy",
          "-disposition:v:1",
          "attached_pic",
          "-y",
          finalFilePath,
        ];
      } else {
        ffmpegArgs = [
          "-i",
          tempFilePath,
          "-i",
          customCoverPath,
          "-map",
          "0:a",
          "-map",
          "1:0",
          "-c:a",
          "copy",
          "-c:v",
          "mjpeg",
          "-id3v2_version",
          "3",
          "-disposition:v",
          "attached_pic",
          "-y",
          finalFilePath,
        ];
      }

      const ffmpegMerge = spawn(FFMPEG_COMMAND, ffmpegArgs);
      ffmpegMerge.on("close", (mergeCode) => {
        try {
          fs.unlinkSync(tempFilePath);
          fs.unlinkSync(customCoverPath);
        } catch (e) {}
        if (mergeCode !== 0)
          return res.status(500).json({ error: "Gagal merge cover." });
        res.json({ message: "Sukses", filename: finalFileName });
      });
    });
  });
});

app.get("/download-file/:filename", (req, res) => {
  const filePath = path.resolve(__dirname, "downloads", req.params.filename);
  if (fs.existsSync(filePath)) res.download(filePath);
  else res.status(404).send("File not found");
});

// Route Catch-All: Apapun URL-nya, kembalikan ke React Frontend
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
