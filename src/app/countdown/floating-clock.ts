import { breakLength, digits, snapshot, type Reminder } from "./clock";

type PipWindow = Window & {
  documentPictureInPicture?: { requestWindow(options: {width: number; height: number}): Promise<Window> };
};

export async function floatClock(getSchedule: () => Reminder[], onClose: () => void) {
  const api = (window as PipWindow).documentPictureInPicture;
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 340;
  const context = canvas.getContext("2d")!;
  function draw() {
    const now = Date.now();
    const { due, rest, time, breakTime, status } = snapshot(getSchedule(), now);
    const remaining = !due && rest ? digits(rest.at - breakLength, now) : time;
    const label = !due && rest ? (breakTime ? "On break" : rest.at <= now ? "Break finished" : "Break starts in")
      : breakTime ? `${status}  ·  Break ${breakTime}` : status;
    context.fillStyle = "#101113";
    context.fillRect(0, 0, 800, 340);
    context.textAlign = "center";
    context.fillStyle = "#fafafa";
    context.font = "bold 38px sans-serif";
    context.fillText(due?.title ?? "MyUMK", 400, 78, 740);
    context.fillStyle = "#ffb13d";
    context.font = "bold 92px monospace";
    context.fillText(!due && breakTime ? breakTime : `${remaining[0]}d ${remaining.slice(1).join(":")}`, 400, 202, 750);
    context.fillStyle = "#eee";
    context.font = "36px sans-serif";
    context.fillText(label, 400, 286);
  }
  draw();
  if (api || !document.pictureInPictureEnabled || !canvas.captureStream) {
    const pip = await api?.requestWindow({ width: 400, height: 170 }).catch(() => null);
    const popup = pip ?? window.open("", "_blank", "popup,width=400,height=170");
    if (!popup) throw new Error("Window blocked");
    popup.document.title = "MyUMK countdown";
    popup.document.body.style.cssText = "margin:0;background:#101113";
    canvas.style.cssText = "width:100vw;height:100vh;object-fit:contain";
    popup.document.body.append(canvas);
    const timer = popup.setInterval(draw, 500);
    popup.addEventListener("pagehide", () => { popup.clearInterval(timer); onClose(); }, { once: true });
    return { popup: !pip, close: () => popup.close() };
  }

  const video = document.createElement("video");
  const stream = canvas.captureStream(2);
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const timer = window.setInterval(draw, 500);
  function release() {
    clearInterval(timer);
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    onClose();
  }
  try {
    await video.play();
    await video.requestPictureInPicture();
    video.addEventListener("leavepictureinpicture", release, { once: true });
    return { popup: false, close: () => {
      if (document.pictureInPictureElement === video) void document.exitPictureInPicture();
      else release();
    } };
  } catch (error) {
    release();
    throw error;
  }
}
