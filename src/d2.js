const ffmpeg = require("fluent-ffmpeg");

function downloadHLS(m3u8Url, output) {
  return new Promise((resolve, reject) => {
    ffmpeg(m3u8Url)
      .outputOptions([
        "-c copy",              // no re-encode
        "-bsf:a aac_adtstoasc"  // fix audio stream
      ])
      .on("start", cmd => {
        console.log("Spawned ffmpeg with command:", cmd);
      })
      .on("progress", progress => {
        process.stdout.write(`Downloading: ${progress.percent?.toFixed(2) || 0}%\r`);
      })
      .on("end", () => {
        console.log("\nDownload finished!");
        resolve();
      })
      .on("error", err => {
        console.error("Error:", err.message);
        reject(err);
      })
      .save(output);
  });
}

// Example usage
// (async () => {
//   try {
//     const m3u8 = "https://k3wrpeu09osl.tnmr.org/hls2/04/02485/1loifbsc6nut_h/index-v1-a1.m3u8?t=w3NRP9zxSvmWVBe3S0XFPfJSF-zkUGQRVecys9CO1eo&s=1758202796&e=28800&f=12429214&srv=cdn1013&i=0.3&sp=0&p1=k3wrpeu09osl&p2=k3wrpeu09osl";
//     await downloadHLS(m3u8, "video.mp4");
//   } catch (err) {
//     console.error("Failed:", err);
//   }
// })();

module.exports = { downloadHLS };
