// Public endpoints use several servers. One may announce a block before another
// can read it, or may not answer at all, so these reads are worth a few more tries.
const MISSING_BLOCK = /header not found|unknown block|block not found/i;

export function errorMessage(err) {
  return err.info?.error?.message ?? err.error?.message ?? err.shortMessage ?? err.message;
}

function isTemporary(err) {
  return err.code === "TIMEOUT" || MISSING_BLOCK.test(errorMessage(err));
}

// For reads only: sending a transaction twice could trade twice
export async function retryRead(action, { attempts = 5, delayMs = 1000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (err) {
      if (attempt === attempts || !isTemporary(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
