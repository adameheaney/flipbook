let host = null;

export function setHost(next) {
  host = next ?? null;
  return () => {
    if (host === next) host = null;
  };
}

export const inApp = () => host !== null;
export const hostConnector = () => host?.connector ?? null;
export const canShoot = () => Boolean(host?.shoot);
export const shoot = (what) => host.shoot(what);
