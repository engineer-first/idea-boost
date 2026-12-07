import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { TEAM_DEVICE_COPY, type TeamDeviceStatus } from "./team-device-copy";

// 運営チームの端末に印を付けた結果を伝える。開いた時点で保存するので、押す操作は置かない。
export function TeamDeviceView({ status }: { status: TeamDeviceStatus }) {
  const copy = TEAM_DEVICE_COPY[status];
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col items-center overflow-y-auto p-4 sm:p-6">
      <Card className="my-auto w-full max-w-md shrink-0">
        <CardHeader className="gap-3">
          <h1 className="flex items-start gap-2 text-xl font-semibold leading-snug text-balance">
            {status === "saving" ? (
              <Spinner className="mt-1 size-5 shrink-0 text-muted-foreground" />
            ) : null}
            {copy.heading}
          </h1>
          <CardDescription className="leading-relaxed">
            {copy.description}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="min-h-11 w-full">
            <a href="/">トップへ</a>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
