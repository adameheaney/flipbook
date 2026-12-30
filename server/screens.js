export const SCREENS = { phone: 390, tablet: 768, laptop: 1440, monitor: 1920 };
export const SCREEN_SIZES = Object.keys(SCREENS);

export const screenOf = (spec) => (typeof spec?.size === 'string' && Object.hasOwn(SCREENS, spec.size) ? spec.size : undefined);
export const drawnWidth = (wide, size) => (wide ? SCREENS[size] ?? SCREENS.laptop : 1180);
