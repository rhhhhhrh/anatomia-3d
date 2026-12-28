#include <Arduino.h>
#include <LSM6DS3.h>
#include <math.h>
#include <Wire.h>

// XIAO nRF52840 Sense Plus. Native USB only, no radio, microphone or storage.
// Library readFloatAccel is g; readFloatGyro is degrees/second.
LSM6DS3 imu(I2C_MODE, 0x6A);
bool ready = false;
uint32_t sequence = 0, lastSample = 0;
bool checkedRead(uint8_t reg, uint8_t *data, uint8_t count) {
  Wire1.beginTransmission(0x6A); Wire1.write(reg);
  if (Wire1.endTransmission() != 0) return false;
  if (Wire1.requestFrom((uint8_t)0x6A,count) != count) {
    while(Wire1.available()) Wire1.read(); return false;
  }
  for(uint8_t i=0;i<count;i++){if(!Wire1.available())return false;data[i]=Wire1.read();}
  return true;
}
bool initChecked() {
  // Sample faster than the 100 Hz USB stream. The lower ranges keep
  // stationary bias and gentle wrist motion well above quantisation noise.
  imu.settings.accelRange = 4;
  imu.settings.accelSampleRate = 208;
  imu.settings.gyroRange = 1000;
  imu.settings.gyroSampleRate = 208;
  if(imu.begin()!=0)return false;
  Wire1.setClock(400000);
  uint8_t ctrl=0;
  if(!checkedRead(0x12,&ctrl,1))return false;
  Wire1.beginTransmission(0x6A);Wire1.write(0x12);Wire1.write(ctrl|0x44);
  if(Wire1.endTransmission()!=0)return false;
  return checkedRead(0x12,&ctrl,1)&&(ctrl&0x44)==0x44;
}
void setup() {
  Serial.begin(115200);
  pinMode(PIN_LSM6DS3TR_C_POWER, OUTPUT);
  digitalWrite(PIN_LSM6DS3TR_C_POWER, HIGH);
  delay(100);
  ready = initChecked();
}
void loop() {
  if (!Serial) { delay(10); return; }
  // Explicit recovery command only; host must also discard calibration.
  if(Serial.available() && Serial.read()=='R')ready=initChecked();
  const uint32_t now = millis();
  if (now - lastSample < 10) { delay(1); return; }
  lastSample = now;
  if (!ready) {
    Serial.println("{\"version\":1,\"deviceId\":\"anatomia-xiao-wrist-candidate\",\"type\":\"error\",\"reason\":\"imu-unavailable\"}");
    delay(1000); return;
  }
  uint8_t raw[12];
  if(!checkedRead(0x22,raw,12)){
    ready=false;
    Serial.println("{\"version\":1,\"deviceId\":\"anatomia-xiao-wrist-candidate\",\"type\":\"error\",\"reason\":\"imu-read-failed\"}");
    return;
  }
  float a[3],g[3];
  for(int i=0;i<3;i++){
    const int16_t gyro=(int16_t)((uint16_t)raw[2*i]|((uint16_t)raw[2*i+1]<<8));
    const int16_t accel=(int16_t)((uint16_t)raw[6+2*i]|((uint16_t)raw[7+2*i]<<8));
    g[i]=imu.calcGyro(gyro);a[i]=imu.calcAccel(accel);
  }
  for (int i=0;i<3;i++) if (!isfinite(a[i]) || !isfinite(g[i])) return;
  Serial.print("{\"version\":1,\"deviceId\":\"anatomia-xiao-wrist-candidate\",\"timestampMs\":");
  Serial.print(now); Serial.print(",\"sequence\":"); Serial.print(++sequence);
  Serial.print(",\"accelG\":[");
  for(int i=0;i<3;i++){if(i)Serial.print(',');Serial.print(a[i],6);}
  Serial.print("],\"gyroDps\":[");
  for(int i=0;i<3;i++){if(i)Serial.print(',');Serial.print(g[i],6);}
  // No physical trigger connected. Never infer a cutting trigger from motion.
  Serial.println("],\"buttons\":{\"primary\":false,\"grip\":false}}");
}
