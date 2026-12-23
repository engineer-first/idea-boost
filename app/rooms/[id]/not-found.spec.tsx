import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import RoomNotFound from "./not-found";

it("開けないルームでは、理由と招待リンクから入ることを伝え、押す所はホームへ戻るだけにする", () => {
  render(<RoomNotFound />);
  expect(
    screen.getByRole("heading", { name: "このルームは開けません" }),
  ).toBeVisible();
  expect(
    screen.getByText(
      "参加していないか、ルームの利用が終了した可能性があります。参加するときは、招待リンクから入ってください。",
    ),
  ).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute(
    "href",
    "/home",
  );
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
