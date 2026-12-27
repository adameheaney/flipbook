export async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw Object.assign(new Error('The request body is not valid JSON.'), { status: 400 });
  }
  if (body === null || typeof body !== 'object') throw Object.assign(new Error('The request body has to be a JSON object.'), { status: 400 });
  return body;
}
