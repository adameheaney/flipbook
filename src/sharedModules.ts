let shared: Promise<void> | null = null;

export function shareModules(): Promise<void> {
  shared ??= Promise.all([import('react'), import('react/jsx-runtime'), import('react-dom'), import('react-dom/client'), import('motion/react'), import('./lucideCore')]).then(
    ([react, jsxRuntime, reactDom, reactDomClient, motion, lucideCore]) => {
      (window as unknown as { __flipbookShared: Record<string, unknown> }).__flipbookShared = {
        react,
        'react/jsx-runtime': jsxRuntime,
        'react-dom': reactDom,
        'react-dom/client': reactDomClient,
        'motion/react': motion,
        '@flipbook/lucide-core': lucideCore,
      };
    },
    (err) => {
      shared = null;
      throw err;
    },
  );
  return shared;
}
