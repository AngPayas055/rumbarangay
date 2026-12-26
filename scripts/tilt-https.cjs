// Test-only USB endpoint. Never forward cookies, account requests or upgrades.
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const { X509Certificate } = require("node:crypto");
const [certPath, keyPath] = process.argv.slice(2);
if (!certPath || !keyPath)
  throw Error(
    "Supply a localhost certificate chain and key paths outside the repository",
  );
const cert = fs.readFileSync(certPath);
if (!new X509Certificate(cert).checkHost("localhost"))
  throw Error("Expected a certificate for localhost");
const server = https.createServer(
  { cert, key: fs.readFileSync(keyPath), minVersion: "TLSv1.2" },
  (req, res) => {
    if (
      req.headers.host !== "localhost:8443" ||
      req.method !== "GET" ||
      !/^\/(?!\/)/.test(req.url)
    ) {
      res.writeHead(403).end();
      return;
    }
    const upstream = http.get(
      { hostname: "127.0.0.1", port: 13000, path: req.url },
      (response) => {
        const headers = {
          "Cache-Control": "no-store",
          "Permissions-Policy":
            "accelerometer=(self), gyroscope=(self), magnetometer=(self)",
        };
        if (response.headers["content-type"])
          headers["Content-Type"] = response.headers["content-type"];
        res.writeHead(response.statusCode, headers);
        response.on("error", () => res.destroy());
        response.pipe(res);
      },
    );
    res.on("close", () => upstream.destroy());
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
  },
);
server.listen(8443, "127.0.0.1", () =>
  console.log("USB practice only: https://localhost:8443"),
);
