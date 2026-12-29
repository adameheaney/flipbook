let shared: Promise<void> | null = null;

export function shareModules(): Promise<void> {
  shared ??= Promise.all([import('react'), import('react/jsx-runtime'), import('react-dom'), import('react-dom/client'), import('motion/react'), import('./lucideCore'), import('./designFlow')]).then(
    ([react, jsxRuntime, reactDom, reactDomClient, motion, lucideCore, flow]) => {
      (window as unknown as { __flipbookShared: Record<string, unknown> }).__flipbookShared = {
        react,
        'react/jsx-runtime': jsxRuntime,
        'react-dom': reactDom,
        'react-dom/client': reactDomClient,
        'motion/react': motion,
        '@flipbook/lucide-core': lucideCore,
        '@flow': flow,
      };
    },
    (err) => {
      shared = null;
      throw err;
    },
  );
  return shared;
}
