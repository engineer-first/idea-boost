// 「決定する」モードは各自の画面だけが持つ。モードで見ている候補は RoomDO に載せず、
// ほかの参加者へ配らない。開いたままの古い画面が送ることがあるので、断りを返さずに捨てる。
import type { MessageHandlers } from "./handler-context";

export const adoptionFocusHandlers: MessageHandlers<"adoption-focus:update"> = {
  "adoption-focus:update": () => {},
};
