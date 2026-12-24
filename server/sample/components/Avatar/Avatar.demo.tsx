import { Avatar, type Props } from "./Avatar";

const PHOTO = "https://i.pravatar.cc/160?img=47";

export default function Demo(props: Partial<Props>) {
  return <Avatar name="Ada Lovelace" src={PHOTO} {...props} />;
}
