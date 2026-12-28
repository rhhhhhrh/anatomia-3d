import type { WristSerialPort } from "../anatomy/dissection/input/WristSerialSession";

const usbVendorId=0x2886;
const application=0x8065;
const bootloader=0x0065;
type DeviceIdentity={usbVendorId?:number;usbProductId?:number};
interface SelectablePort extends WristSerialPort {getInfo():DeviceIdentity}
export interface WebSerial {
  requestPort(options:{filters:{usbVendorId:number;usbProductId:number}[]}):Promise<SelectablePort>;
}

/** Both states belong to the same board. A user may select the UF2 interface
 * to see why streaming is unavailable, but the app must never open that port. */
export async function selectWristPort(serial:WebSerial):Promise<WristSerialPort>{
  let port:SelectablePort;
  try {
    port=await serial.requestPort({filters:[
      {usbVendorId,usbProductId:application},
      {usbVendorId,usbProductId:bootloader}
    ]});
  } catch (error) {
    const name=error instanceof Error?error.name:"";
    if(name==="NotFoundError"||name==="AbortError")throw Error("selection-cancelled");
    if(name==="SecurityError")throw Error("blocked-by-browser");
    throw error;
  }
  const info=port.getInfo?.();
  if(info?.usbVendorId!==usbVendorId)throw Error("unknown-port");
  if(info.usbProductId===bootloader)throw Error("board-in-bootloader");
  if(info.usbProductId!==application)throw Error("unknown-port");
  return port;
}
export function explainWristConnection(reason:string){
  if(reason==="board-in-bootloader")return "板子正在烧录模式。轻按一次 RESET，等 XIAO-SENSE 小盘消失后重新连接。请勿双击。";
  if(reason==="unknown-port")return "未能确认是 XIAO 的运行端口。请检查数据线，重新选择板子。";
  if(reason==="blocked-by-browser")return "浏览器限制了串口访问，请在电脑端 Chrome 或 Edge 中直接打开本机图谱。";
  if(/select|cancel|choose/i.test(reason))return "未选择设备。若列表为空，请检查 USB 数据线和板子的运行模式。";
  return "无法打开端口。请先关闭占用串口的程序或其他图谱标签页，再重试。";
}
