/**
 * Server-Sent Events (SSE) for real-time pipeline progress
 * Clients connect to /stream/:jobId and receive live stage updates
 */

const streams = new Map(); // jobId -> array of response objects

function addClient(jobId, res) {
  if (!streams.has(jobId)) {
    streams.set(jobId, []);
  }
  streams.get(jobId).push(res);
  
  // Setup SSE headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });
  
  // Send initial connection confirmation
  res.write(`data: ${JSON.stringify({ type: 'connected', jobId })}\n\n`);
}

function sendProgress(jobId, data) {
  const clients = streams.get(jobId);
  if (!clients) return;
  
  const message = `data: ${JSON.stringify(data)}\n\n`;
  clients.forEach(res => {
    try {
      res.write(message);
    } catch (e) {
      // Client disconnected
    }
  });
}

function completeStream(jobId, result) {
  const clients = streams.get(jobId);
  if (!clients) return;
  
  clients.forEach(res => {
    try {
      res.write(`data: ${JSON.stringify({ type: 'complete', result })}\n\n`);
      res.end();
    } catch (e) {
      // Client disconnected
    }
  });
  
  streams.delete(jobId);
}

function removeClient(jobId, res) {
  const clients = streams.get(jobId);
  if (!clients) return;
  
  const index = clients.indexOf(res);
  if (index > -1) {
    clients.splice(index, 1);
  }
  
  if (clients.length === 0) {
    streams.delete(jobId);
  }
}

module.exports = { addClient, sendProgress, completeStream, removeClient };
