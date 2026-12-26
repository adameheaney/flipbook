export const soonest = (drawn, ms) => Promise.race([drawn, new Promise((late) => setTimeout(late, ms))]);

export function coverOrder({ load, spot, leave, drop }) {
  let seen = false;
  return {
    drawn: load().then(() => {
      seen = true;
    }, drop),
    async lift() {
      if (seen) await leave(await spot());
      drop();
    },
  };
}
