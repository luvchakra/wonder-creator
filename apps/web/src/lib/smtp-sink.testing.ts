import net from "node:net";

/** A minimal SMTP server on loopback that records the login and the message it is handed. */
export function smtpSink(opts: { rejectAuth?: boolean } = {}) {
  const seen = { auth: "", mailFrom: "", rcpt: [] as string[], data: "" };
  const server = net.createServer((sock) => {
    let buf = "";
    let inData = false;
    let authLogin: "user" | "pass" | null = null;
    let user = "";
    sock.write("220 sink ESMTP\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString();
      let i: number;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            sock.write("250 queued\r\n");
          } else seen.data += line + "\n";
          continue;
        }
        if (authLogin === "user") {
          user = Buffer.from(line, "base64").toString();
          authLogin = "pass";
          sock.write("334 UGFzc3dvcmQ6\r\n");
          continue;
        }
        if (authLogin === "pass") {
          authLogin = null;
          seen.auth = `${user}:${Buffer.from(line, "base64").toString()}`;
          sock.write(opts.rejectAuth ? "535 Authentication failed\r\n" : "235 ok\r\n");
          continue;
        }
        const cmd = line.toUpperCase();
        if (cmd.startsWith("EHLO")) sock.write("250-sink\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (cmd.startsWith("AUTH PLAIN")) {
          const [, u, p] = Buffer.from(line.split(" ")[2] ?? "", "base64").toString().split("\0");
          seen.auth = `${u}:${p}`;
          sock.write(opts.rejectAuth ? "535 Authentication failed\r\n" : "235 ok\r\n");
        } else if (cmd.startsWith("AUTH LOGIN")) {
          authLogin = "user";
          sock.write("334 VXNlcm5hbWU6\r\n");
        } else if (cmd.startsWith("MAIL FROM")) {
          seen.mailFrom = line;
          sock.write("250 ok\r\n");
        } else if (cmd.startsWith("RCPT TO")) {
          seen.rcpt.push(line);
          sock.write("250 ok\r\n");
        } else if (cmd === "DATA") {
          inData = true;
          sock.write("354 go\r\n");
        } else if (cmd === "QUIT") {
          sock.write("221 bye\r\n");
          sock.end();
        } else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise<{ port: number; seen: typeof seen; close: () => void }>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as net.AddressInfo).port, seen, close: () => server.close() })),
  );
}
