import styles from './Avatar.module.css';

export function Avatar({ name, src }: { name: string; src?: string }) {
  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return <span className={styles.avatar}>{src ? <img src={src} alt="" /> : initials}</span>;
}
