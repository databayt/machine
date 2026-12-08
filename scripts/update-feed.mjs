// A one-release update feed on this computer, for scripts/windows-update.ps1 (CI only).
//   node scripts/update-feed.mjs <port> <setup.exe> <version> <log>
// The log gets "check" when the app asks for the feed and "sent" when the whole installer went out ("cut" when not).
import { appendFileSync, createReadStream, readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"

const [port, setup, version, log] = process.argv.slice(2)
const url = `http://127.0.0.1:${port}/setup.exe`
const signature = readFileSync(`${setup}.sig`, "utf8").trim()
const note = (line) => appendFileSync(log, `${line}\n`)

createServer((req, res) => {
  if (req.url === "/latest.json") {
    note("check")
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify({ version, notes: "test", pub_date: new Date().toISOString(), platforms: { "windows-x86_64": { signature, url } } }))
  } else if (req.url === "/setup.exe") {
    const { size } = statSync(setup)
    const file = createReadStream(setup)
    res.setHeader("content-length", size)
    // Not "finish": the app hangs up at the last byte, often before this side has ended the response.
    res.on("close", () => note(file.bytesRead === size ? "sent" : `cut at ${file.bytesRead} of ${size}`))
    file.pipe(res)
  } else {
    res.statusCode = 404
    res.end()
  }
}).listen(Number(port), "127.0.0.1", () => note("ready"))
