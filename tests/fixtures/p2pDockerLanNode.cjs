const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const SecretStreamModule = require('@hyperswarm/secret-stream');
const SecretStream = SecretStreamModule.default || SecretStreamModule;

const role = process.env.P2P_DOCKER_ROLE;
const proofDir = '/proof';
const port = 39393;
const digestBlocks = (blocks) => {
  const hash = crypto.createHash('sha256');
  for (const block of blocks) hash.update(block);
  return hash.digest('hex');
};
const waitFor = async (file, timeoutMs = 60_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${file}`);
};

const sender = async () => {
  const blocks = Array.from({ length: 256 }, (_, index) => Buffer.from(JSON.stringify({
    sequence: index,
    type: index % 3 === 0 ? 'card' : index % 3 === 1 ? 'set' : 'library-index',
    id: `docker-lan-${index}`,
    payload: 'L'.repeat(2048),
  })));
  const manifest = {
    route: 'docker-bridge-lan',
    schema: 'hapa.p2p.docker-lan-block-proof.v1',
    length: blocks.length,
    byteLength: blocks.reduce((total, block) => total + block.length, 0),
    digest: digestBlocks(blocks),
  };
  await fsp.writeFile(path.join(proofDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const connections = new Set();
  const server = net.createServer((socket) => {
    const noise = new SecretStream(true, socket);
    connections.add(noise);
    noise.once('close', () => connections.delete(noise));
    void noise.opened.then(() => {
      for (let index = 0; index < blocks.length; index += 1) {
        noise.write(`${JSON.stringify({ index, value: blocks[index].toString('base64') })}\n`);
      }
      noise.end();
    });
  });
  await new Promise((resolve, reject) => server.listen(port, '0.0.0.0', resolve).once('error', reject));
  await fsp.writeFile(path.join(proofDir, 'sender-ready.json'), `${JSON.stringify({ pid: process.pid, port, manifest })}\n`);
  await waitFor(path.join(proofDir, 'receiver-proof.json'));
  for (const connection of connections) connection.destroy();
  await new Promise((resolve) => server.close(resolve));
  const cleanup = { openCores: 0, connections: connections.size, serverListening: server.listening };
  await fsp.writeFile(path.join(proofDir, 'sender-cleanup.json'), `${JSON.stringify(cleanup, null, 2)}\n`);
  console.log(JSON.stringify({ role: 'sender', manifest, cleanup }));
};

const receiver = async () => {
  const manifestPath = path.join(proofDir, 'manifest.json');
  await waitFor(manifestPath);
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
  const socket = net.connect({ host: 'p2p-v2-sender', port });
  await new Promise((resolve, reject) => socket.once('connect', resolve).once('error', reject));
  const remoteAddress = socket.remoteAddress;
  const localAddress = socket.localAddress;
  const noise = new SecretStream(false, socket);
  await noise.opened;
  let buffered = '';
  const blocks = [];
  await new Promise((resolve, reject) => {
    noise.on('data', (chunk) => {
      buffered += chunk.toString('utf8');
      let split = buffered.indexOf('\n');
      while (split >= 0) {
        const raw = buffered.slice(0, split);
        buffered = buffered.slice(split + 1);
        if (raw) {
          const message = JSON.parse(raw);
          blocks[message.index] = Buffer.from(message.value, 'base64');
        }
        split = buffered.indexOf('\n');
      }
    });
    noise.once('end', resolve);
    noise.once('error', reject);
  });
  const byteLength = blocks.reduce((total, block) => total + block.length, 0);
  const digest = digestBlocks(blocks);
  const proof = {
    role: 'receiver',
    route: manifest.route,
    localAddress,
    remoteAddress,
    encrypted: true,
    length: blocks.length,
    contiguousLength: blocks.filter(Boolean).length,
    byteLength,
    digest,
    parity: blocks.length === manifest.length && byteLength === manifest.byteLength && digest === manifest.digest,
  };
  noise.destroy();
  await fsp.writeFile(path.join(proofDir, 'receiver-proof.json'), `${JSON.stringify(proof, null, 2)}\n`);
  console.log(JSON.stringify(proof));
};

(role === 'sender' ? sender() : receiver()).catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
