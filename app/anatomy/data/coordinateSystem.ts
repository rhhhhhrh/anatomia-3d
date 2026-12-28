export const anatomyCoordinateSystem = {
  handedness: "right-handed",
  rightAxis: "+X",
  superiorAxis: "+Y",
  anteriorAxis: "+Z",
  originDescription: "body center near pelvis",
  unit: "meter",
  expectedHeight: 1.75,
  defaultFacing: "+Z (anterior faces the camera)",
  initialCameraDirection: "camera is placed on +Z and looks toward the origin",
} as const;

export type AnatomyAxis = "x" | "y" | "z";

export const anatomicalPlaneAxes = {
  sagittal: "x",
  coronal: "z",
  transverse: "y",
} as const satisfies Record<string, AnatomyAxis>;

