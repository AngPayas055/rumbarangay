import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {request} from "node:https";
import {isIPv4} from "node:net";
import {chromium, expect} from "@playwright/test";

const [, , ip, pin] = process.argv;
assert(isIPv4(ip) && pin && process.env.GITHUB_ACTIONS === "true");
const host = "beta.rumbarangay.com", origin = "https://" + host;
const gate = process.env.BETA_TEST_PASSWORD;
assert(gate && gate.length === 48);
const docker = (...args) => execFileSync("docker", args, {encoding: "utf8", timeout: 15000}).trim();
const project = "rumbarangay-beta";
const service = name => project + "-beta-" + name + "-1";
const net = name => project + "_" + name;
for (const [name, cpu, mb, networks] of [
  ["web", .2, 384, ["ingress"]], ["rooms", .4, 384, ["data","ingress","mail"]],
  ["mail", .05, 128, ["mail"]], ["db", .15, 384, ["data"]]
]) {
  const id = service(name);
  const inspect = field => JSON.parse(docker("inspect", "-f", "{{json ." + field + "}}", id));
  assert.equal(inspect("HostConfig.NanoCpus"), cpu * 1e9);
  assert.equal(inspect("HostConfig.Memory"), mb * 1048576);
  assert.equal(inspect("HostConfig.MemorySwap"), mb * 1048576);
  assert.equal(docker("port", id), "");
  assert.deepEqual(Object.keys(inspect("NetworkSettings.Networks")).sort(), networks.map(net));
  if (name === "db" || name === "rooms")
    assert(inspect("Mounts").some(m => m.Name === net(name === "db" ? "pg17" : "outbox")));
}
for (const name of ["ingress","data","mail"])
  assert.equal(docker("network","inspect","-f","{{.Internal}}",net(name)),"true");
const versions = docker("exec",service("db"),"psql","-U","postgres","-d","rum_beta","-Atc","select name from schema_versions order by name");
assert(versions.includes("003_controls.sql"));
console.log("Migrations, private networks, volumes, ports and cgroup limits passed");

function probe(path, password, ws = false) {
  return new Promise((resolve,reject) => {
    const headers = {host, origin};
    if (password) headers.authorization = "Basic " + Buffer.from("qa:" + password).toString("base64");
    if (ws) Object.assign(headers, {connection:"Upgrade",upgrade:"websocket",
      "Sec-WebSocket-Version":"13","Sec-WebSocket-Key":randomBytes(16).toString("base64")});
    const req = request({hostname:ip, servername:host, path, headers,
      method: path.startsWith("/account/") || path.startsWith("/matchmake/") ? "POST" : "GET",
      signal:AbortSignal.timeout(10000)}, res => {
      res.destroy();
      resolve(res.statusCode);
    });
    req.on("upgrade",(_,socket)=>{socket.destroy();resolve(101)});
    req.on("error",reject);
    req.end();
  });
}
for (const password of [null,"wrong"]) {
  for (const path of ["/","/_next/static/test.js","/rooms","/health","/version","/account/me","/matchmake/create/private"])
    assert.equal(await probe(path,password),401,path);
  assert.equal(await probe("/test/room",password,true),401);
}
assert.equal(await probe("/health",gate),200);
console.log("Missing and incorrect passwords denied on UI, assets, SSE, API and WebSocket upgrades");

const browser = await chromium.launch({args:["--enable-unsafe-swiftshader",
  "--host-resolver-rules=MAP " + host + " " + ip, "--ignore-certificate-errors-spki-list=" + pin]});
try {
  async function open() {
    const p = await browser.newPage({httpCredentials:{username:"qa",password:gate},viewport:{width:1200,height:750}});
    p.setDefaultTimeout(20000);
    await p.goto(origin);
    await p.locator(".circuitTop h1").waitFor();
    assert.match(await p.locator(".circuitTop h1").evaluate(el=>getComputedStyle(el,"::after").content),/BETA/);
    return p;
  }
  const a=await open();
  async function post(action,data={},expected=200) {
    const result = await a.evaluate(async ([action,body])=>{
      const r=await fetch("/account/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      return [r.status,await r.json()];
    },[action,data]);
    assert.equal(result[0],expected,action);
    return result[1];
  }
  const username="BetaQA",email="beta@example.test",password=randomBytes(18).toString("hex");
  assert.notEqual((await post("register",{username,email,password,confirmation:password},201)).verificationEmailSent,false);
  await post("login",{login:username,password},403);
  // Only the backend can reach Mailpit. Never print the message or token.
  const token=docker("exec",service("rooms"),"node","-e",`
    (async()=>{
      const api="http://beta-mail:8025/api/v1/";
      const inbox=await (await fetch(api+"messages")).json();
      const message=await (await fetch(api+"message/"+inbox.messages[0].ID)).json();
      const token=message.Text.split("https://beta.rumbarangay.com/#verify=")[1]?.trim().split(/\\s/)[0];
      if(!token)process.exit(1);
      process.stdout.write(token);
    })().catch(()=>process.exit(1))`);
  await post("verify",{token});
  await post("login",{login:username,password});
  assert.equal((await post("me")).profile.username,username);
  await post("logout");
  assert.equal((await post("me")).profile,null);
  console.log("Mailpit registration, verification, login, session and logout passed");
  const b=await open();
  const click=(page,name)=>page.getByRole("button",{name,exact:true}).click();
  for(const [page,name] of [[a,"Ana"],[b,"Ben"]]){
    await page.evaluate(()=>{
      const Original=window.WebSocket;
      window.WebSocket=class extends Original {constructor(...args){super(...args);window.betaSocket=this;}};
    });
    await click(page,"Multiplayer");
    await page.getByLabel("Nickname").fill(name);
  }
  await click(a,"Public");
  await click(a,"Create Room");
  await click(b,"Join Ana's room");
  for(const p of [a,b]){
    await expect(p.locator(".driverRow")).toHaveCount(2,{timeout:15000});
    assert(await p.evaluate(()=>window.betaSocket?.readyState===1 && window.betaSocket.url.startsWith("wss://beta.rumbarangay.com/")));
  }
  console.log("BETA badge, browser password cache, discovery and two-driver WSS passed");
} finally { await browser.close(); }
