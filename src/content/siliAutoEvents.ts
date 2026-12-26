export interface ISiliDoorAutoEvent {
    readonly id: string;
    readonly kind: 'door';
    readonly flagKey: string;
    readonly targetValue: number;
    readonly x: number;
    readonly y: number;
}

export interface ISiliHideSelfAutoEvent {
    readonly id: string;
    readonly kind: 'hideSelf';
    readonly switchKey: string;
    readonly x: number;
    readonly y: number;
}

export type SiliAutoEvent = ISiliDoorAutoEvent | ISiliHideSelfAutoEvent;

export const SILI_AUTO_EVENTS_BY_FLOOR: Readonly<
    Record<string, readonly SiliAutoEvent[]>
> = {
    "MT39": [
        {
            "id": "MT39:5,8:0",
            "kind": "hideSelf",
            "switchKey": "switch:MT39@5@8:A",
            "x": 5,
            "y": 8
        }
    ],
    "MT85": [
        {
            "id": "MT85:9,3:0",
            "kind": "door",
            "flagKey": "door_MT85_9_3",
            "targetValue": 4,
            "x": 9,
            "y": 3
        }
    ],
    "MT86": [
        {
            "id": "MT86:3,4:0",
            "kind": "door",
            "flagKey": "door_MT86_3_4",
            "targetValue": 2,
            "x": 3,
            "y": 4
        },
        {
            "id": "MT86:3,6:0",
            "kind": "door",
            "flagKey": "door_MT86_3_6",
            "targetValue": 4,
            "x": 3,
            "y": 6
        }
    ],
    "MT88": [
        {
            "id": "MT88:7,2:0",
            "kind": "door",
            "flagKey": "door_MT88_7_2",
            "targetValue": 6,
            "x": 7,
            "y": 2
        },
        {
            "id": "MT88:8,2:0",
            "kind": "door",
            "flagKey": "door_MT88_8_2",
            "targetValue": 6,
            "x": 8,
            "y": 2
        },
        {
            "id": "MT88:9,2:0",
            "kind": "door",
            "flagKey": "door_MT88_9_2",
            "targetValue": 9,
            "x": 9,
            "y": 2
        }
    ],
    "MT93": [
        {
            "id": "MT93:10,4:0",
            "kind": "door",
            "flagKey": "door_MT93_10_4",
            "targetValue": 4,
            "x": 10,
            "y": 4
        },
        {
            "id": "MT93:2,9:0",
            "kind": "door",
            "flagKey": "door_MT93_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        }
    ],
    "MT95": [
        {
            "id": "MT95:10,7:0",
            "kind": "door",
            "flagKey": "door_MT95_10_7",
            "targetValue": 2,
            "x": 10,
            "y": 7
        }
    ],
    "MT96": [
        {
            "id": "MT96:6,8:0",
            "kind": "door",
            "flagKey": "door_MT96_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "MT96:5,7:0",
            "kind": "door",
            "flagKey": "door_MT96_5_7",
            "targetValue": 4,
            "x": 5,
            "y": 7
        },
        {
            "id": "MT96:7,7:0",
            "kind": "door",
            "flagKey": "door_MT96_7_7",
            "targetValue": 4,
            "x": 7,
            "y": 7
        },
        {
            "id": "MT96:6,6:0",
            "kind": "door",
            "flagKey": "door_MT96_6_6",
            "targetValue": 4,
            "x": 6,
            "y": 6
        }
    ],
    "Map103": [
        {
            "id": "Map103:2,8:0",
            "kind": "door",
            "flagKey": "door_Map103_2_8",
            "targetValue": 2,
            "x": 2,
            "y": 8
        },
        {
            "id": "Map103:10,4:0",
            "kind": "door",
            "flagKey": "door_Map103_10_4",
            "targetValue": 2,
            "x": 10,
            "y": 4
        }
    ],
    "Map108": [
        {
            "id": "Map108:6,4:0",
            "kind": "door",
            "flagKey": "door_Map108_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        }
    ],
    "Map110": [
        {
            "id": "Map110:2,6:0",
            "kind": "door",
            "flagKey": "door_Map110_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        },
        {
            "id": "Map110:4,4:0",
            "kind": "door",
            "flagKey": "door_Map110_4_4",
            "targetValue": 2,
            "x": 4,
            "y": 4
        },
        {
            "id": "Map110:8,4:0",
            "kind": "door",
            "flagKey": "door_Map110_8_4",
            "targetValue": 2,
            "x": 8,
            "y": 4
        },
        {
            "id": "Map110:10,6:0",
            "kind": "door",
            "flagKey": "door_Map110_10_6",
            "targetValue": 2,
            "x": 10,
            "y": 6
        },
        {
            "id": "Map110:10,9:0",
            "kind": "door",
            "flagKey": "door_Map110_10_9",
            "targetValue": 2,
            "x": 10,
            "y": 9
        }
    ],
    "Map111": [
        {
            "id": "Map111:2,2:0",
            "kind": "door",
            "flagKey": "door_Map111_2_2",
            "targetValue": 2,
            "x": 2,
            "y": 2
        }
    ],
    "Map112": [
        {
            "id": "Map112:2,2:0",
            "kind": "door",
            "flagKey": "door_Map112_2_2",
            "targetValue": 2,
            "x": 2,
            "y": 2
        },
        {
            "id": "Map112:2,9:0",
            "kind": "door",
            "flagKey": "door_Map112_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        }
    ],
    "Map115": [
        {
            "id": "Map115:10,8:0",
            "kind": "door",
            "flagKey": "door_Map115_10_8",
            "targetValue": 2,
            "x": 10,
            "y": 8
        },
        {
            "id": "Map115:10,2:0",
            "kind": "door",
            "flagKey": "door_Map115_10_2",
            "targetValue": 4,
            "x": 10,
            "y": 2
        }
    ],
    "Map118": [
        {
            "id": "Map118:10,8:0",
            "kind": "door",
            "flagKey": "door_Map118_10_8",
            "targetValue": 2,
            "x": 10,
            "y": 8
        }
    ],
    "Map120": [
        {
            "id": "Map120:6,9:0",
            "kind": "door",
            "flagKey": "door_Map120_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map120:6,6:0",
            "kind": "door",
            "flagKey": "door_Map120_6_6",
            "targetValue": 4,
            "x": 6,
            "y": 6
        }
    ],
    "Map127": [
        {
            "id": "Map127:6,4:0",
            "kind": "door",
            "flagKey": "door_Map127_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map127:6,6:0",
            "kind": "door",
            "flagKey": "door_Map127_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map127:6,10:0",
            "kind": "door",
            "flagKey": "door_Map127_6_10",
            "targetValue": 2,
            "x": 6,
            "y": 10
        }
    ],
    "Map129": [
        {
            "id": "Map129:4,6:0",
            "kind": "door",
            "flagKey": "door_Map129_4_6",
            "targetValue": 2,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map129:10,3:0",
            "kind": "door",
            "flagKey": "door_Map129_10_3",
            "targetValue": 4,
            "x": 10,
            "y": 3
        }
    ],
    "Map131": [
        {
            "id": "Map131:2,2:0",
            "kind": "door",
            "flagKey": "door_Map131_2_2",
            "targetValue": 2,
            "x": 2,
            "y": 2
        }
    ],
    "Map134": [
        {
            "id": "Map134:5,6:0",
            "kind": "door",
            "flagKey": "door_Map134_5_6",
            "targetValue": 2,
            "x": 5,
            "y": 6
        },
        {
            "id": "Map134:10,2:0",
            "kind": "door",
            "flagKey": "door_Map134_10_2",
            "targetValue": 2,
            "x": 10,
            "y": 2
        }
    ],
    "Map135": [
        {
            "id": "Map135:4,6:0",
            "kind": "door",
            "flagKey": "door_Map135_4_6",
            "targetValue": 4,
            "x": 4,
            "y": 6
        }
    ],
    "Map138": [
        {
            "id": "Map138:6,5:0",
            "kind": "door",
            "flagKey": "door_Map138_6_5",
            "targetValue": 4,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map138:6,8:0",
            "kind": "door",
            "flagKey": "door_Map138_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map138:6,11:0",
            "kind": "door",
            "flagKey": "door_Map138_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map142": [
        {
            "id": "Map142:9,10:0",
            "kind": "door",
            "flagKey": "door_Map142_9_10",
            "targetValue": 2,
            "x": 9,
            "y": 10
        }
    ],
    "Map145": [
        {
            "id": "Map145:5,4:0",
            "kind": "door",
            "flagKey": "door_Map145_5_4",
            "targetValue": 8,
            "x": 5,
            "y": 4
        },
        {
            "id": "Map145:4,2:0",
            "kind": "door",
            "flagKey": "door_Map145_4_2",
            "targetValue": 2,
            "x": 4,
            "y": 2
        },
        {
            "id": "Map145:6,2:0",
            "kind": "door",
            "flagKey": "door_Map145_6_2",
            "targetValue": 4,
            "x": 6,
            "y": 2
        },
        {
            "id": "Map145:10,2:0",
            "kind": "door",
            "flagKey": "door_Map145_10_2",
            "targetValue": 2,
            "x": 10,
            "y": 2
        },
        {
            "id": "Map145:8,4:0",
            "kind": "door",
            "flagKey": "door_Map145_8_4",
            "targetValue": 2,
            "x": 8,
            "y": 4
        },
        {
            "id": "Map145:9,6:0",
            "kind": "door",
            "flagKey": "door_Map145_9_6",
            "targetValue": 2,
            "x": 9,
            "y": 6
        },
        {
            "id": "Map145:10,7:0",
            "kind": "door",
            "flagKey": "door_Map145_10_7",
            "targetValue": 3,
            "x": 10,
            "y": 7
        }
    ],
    "Map147": [
        {
            "id": "Map147:2,6:0",
            "kind": "door",
            "flagKey": "door_Map147_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        },
        {
            "id": "Map147:8,4:0",
            "kind": "door",
            "flagKey": "door_Map147_8_4",
            "targetValue": 2,
            "x": 8,
            "y": 4
        }
    ],
    "Map148": [
        {
            "id": "Map148:8,10:0",
            "kind": "door",
            "flagKey": "door_Map148_8_10",
            "targetValue": 2,
            "x": 8,
            "y": 10
        }
    ],
    "Map149": [
        {
            "id": "Map149:5,5:0",
            "kind": "door",
            "flagKey": "door_Map149_5_5",
            "targetValue": 4,
            "x": 5,
            "y": 5
        }
    ],
    "Map156": [
        {
            "id": "Map156:6,8:0",
            "kind": "door",
            "flagKey": "door_Map156_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map156:6,10:0",
            "kind": "door",
            "flagKey": "door_Map156_6_10",
            "targetValue": 2,
            "x": 6,
            "y": 10
        }
    ],
    "Map160": [
        {
            "id": "Map160:6,11:0",
            "kind": "door",
            "flagKey": "door_Map160_6_11",
            "targetValue": 6,
            "x": 6,
            "y": 11
        },
        {
            "id": "Map160:9,8:0",
            "kind": "door",
            "flagKey": "door_Map160_6_11",
            "targetValue": 6,
            "x": 9,
            "y": 8
        },
        {
            "id": "Map160:3,8:0",
            "kind": "door",
            "flagKey": "door_Map160_6_11",
            "targetValue": 6,
            "x": 3,
            "y": 8
        }
    ],
    "Map166": [
        {
            "id": "Map166:10,8:0",
            "kind": "door",
            "flagKey": "door_Map166_10_8",
            "targetValue": 2,
            "x": 10,
            "y": 8
        }
    ],
    "Map167": [
        {
            "id": "Map167:6,2:0",
            "kind": "door",
            "flagKey": "door_Map167_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map169": [
        {
            "id": "Map169:6,11:0",
            "kind": "door",
            "flagKey": "door_Map169_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map173": [
        {
            "id": "Map173:2,3:0",
            "kind": "door",
            "flagKey": "door_Map173_2_3",
            "targetValue": 4,
            "x": 2,
            "y": 3
        }
    ],
    "Map175": [
        {
            "id": "Map175:3,5:0",
            "kind": "door",
            "flagKey": "door_Map175_3_5",
            "targetValue": 2,
            "x": 3,
            "y": 5
        },
        {
            "id": "Map175:3,2:0",
            "kind": "door",
            "flagKey": "door_Map175_3_2",
            "targetValue": 2,
            "x": 3,
            "y": 2
        }
    ],
    "Map176": [
        {
            "id": "Map176:4,10:0",
            "kind": "door",
            "flagKey": "door_Map176_4_10",
            "targetValue": 2,
            "x": 4,
            "y": 10
        }
    ],
    "Map177": [
        {
            "id": "Map177:6,9:0",
            "kind": "door",
            "flagKey": "door_Map177_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map177:10,5:0",
            "kind": "door",
            "flagKey": "door_Map177_10_5",
            "targetValue": 4,
            "x": 10,
            "y": 5
        }
    ],
    "Map178": [
        {
            "id": "Map178:2,7:0",
            "kind": "door",
            "flagKey": "door_Map178_2_7",
            "targetValue": 2,
            "x": 2,
            "y": 7
        }
    ],
    "Map179": [
        {
            "id": "Map179:2,4:0",
            "kind": "door",
            "flagKey": "door_Map179_2_4",
            "targetValue": 4,
            "x": 2,
            "y": 4
        }
    ],
    "Map180": [
        {
            "id": "Map180:6,7:0",
            "kind": "door",
            "flagKey": "door_Map180_6_7",
            "targetValue": 8,
            "x": 6,
            "y": 7
        }
    ],
    "Map186": [
        {
            "id": "Map186:4,3:0",
            "kind": "door",
            "flagKey": "door_Map186_4_3",
            "targetValue": 2,
            "x": 4,
            "y": 3
        }
    ],
    "Map194": [
        {
            "id": "Map194:2,2:0",
            "kind": "door",
            "flagKey": "door_Map194_2_2",
            "targetValue": 4,
            "x": 2,
            "y": 2
        }
    ],
    "Map196": [
        {
            "id": "Map196:11,4:0",
            "kind": "door",
            "flagKey": "door_Map196_11_4",
            "targetValue": 2,
            "x": 11,
            "y": 4
        }
    ],
    "Map199": [
        {
            "id": "Map199:6,5:0",
            "kind": "door",
            "flagKey": "door_Map199_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map199:6,8:0",
            "kind": "door",
            "flagKey": "door_Map199_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map199:6,11:0",
            "kind": "door",
            "flagKey": "door_Map199_6_11",
            "targetValue": 2,
            "x": 6,
            "y": 11
        }
    ],
    "Map202": [
        {
            "id": "Map202:4,9:0",
            "kind": "door",
            "flagKey": "door_Map202_4_9",
            "targetValue": 2,
            "x": 4,
            "y": 9
        },
        {
            "id": "Map202:2,4:0",
            "kind": "door",
            "flagKey": "door_Map202_2_4",
            "targetValue": 1,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map202:5,3:0",
            "kind": "door",
            "flagKey": "door_Map202_5_3",
            "targetValue": 1,
            "x": 5,
            "y": 3
        },
        {
            "id": "Map202:4,5:0",
            "kind": "door",
            "flagKey": "door_Map202_4_5",
            "targetValue": 1,
            "x": 4,
            "y": 5
        },
        {
            "id": "Map202:2,10:0",
            "kind": "door",
            "flagKey": "door_Map202_4_9",
            "targetValue": 2,
            "x": 2,
            "y": 10
        },
        {
            "id": "Map202:5,11:0",
            "kind": "door",
            "flagKey": "door_Map202_4_9",
            "targetValue": 2,
            "x": 5,
            "y": 11
        }
    ],
    "Map205": [
        {
            "id": "Map205:9,4:0",
            "kind": "door",
            "flagKey": "door_Map205_9_4",
            "targetValue": 2,
            "x": 9,
            "y": 4
        },
        {
            "id": "Map205:3,3:0",
            "kind": "door",
            "flagKey": "door_Map205_3_3",
            "targetValue": 2,
            "x": 3,
            "y": 3
        },
        {
            "id": "Map205:3,6:0",
            "kind": "door",
            "flagKey": "door_Map205_3_6",
            "targetValue": 2,
            "x": 3,
            "y": 6
        },
        {
            "id": "Map205:7,10:0",
            "kind": "door",
            "flagKey": "door_Map205_7_10",
            "targetValue": 1,
            "x": 7,
            "y": 10
        }
    ],
    "Map206": [
        {
            "id": "Map206:6,5:0",
            "kind": "door",
            "flagKey": "door_Map206_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        }
    ],
    "Map213": [
        {
            "id": "Map213:9,6:0",
            "kind": "door",
            "flagKey": "door_Map213_9_6",
            "targetValue": 6,
            "x": 9,
            "y": 6
        }
    ],
    "Map214": [
        {
            "id": "Map214:6,3:0",
            "kind": "door",
            "flagKey": "door_Map214_6_3",
            "targetValue": 6,
            "x": 6,
            "y": 3
        }
    ],
    "Map216": [
        {
            "id": "Map216:4,3:0",
            "kind": "door",
            "flagKey": "door_Map216_4_3",
            "targetValue": 8,
            "x": 4,
            "y": 3
        }
    ],
    "Map218": [
        {
            "id": "Map218:11,6:0",
            "kind": "door",
            "flagKey": "door_Map218_11_6",
            "targetValue": 6,
            "x": 11,
            "y": 6
        }
    ],
    "Map219": [
        {
            "id": "Map219:6,7:0",
            "kind": "door",
            "flagKey": "door_Map219_6_7",
            "targetValue": 4,
            "x": 6,
            "y": 7
        },
        {
            "id": "Map219:6,9:0",
            "kind": "door",
            "flagKey": "door_Map219_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map219:6,11:0",
            "kind": "door",
            "flagKey": "door_Map219_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map223": [
        {
            "id": "Map223:8,2:0",
            "kind": "door",
            "flagKey": "door_Map223_8_2",
            "targetValue": 2,
            "x": 8,
            "y": 2
        },
        {
            "id": "Map223:8,10:0",
            "kind": "door",
            "flagKey": "door_Map223_8_10",
            "targetValue": 4,
            "x": 8,
            "y": 10
        },
        {
            "id": "Map223:8,6:0",
            "kind": "door",
            "flagKey": "door_Map223_8_6",
            "targetValue": 4,
            "x": 8,
            "y": 6
        },
        {
            "id": "Map223:6,8:0",
            "kind": "door",
            "flagKey": "door_Map223_8_6",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map223:4,6:0",
            "kind": "door",
            "flagKey": "door_Map223_8_6",
            "targetValue": 4,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map223:2,8:0",
            "kind": "door",
            "flagKey": "door_Map223_2_8",
            "targetValue": 2,
            "x": 2,
            "y": 8
        }
    ],
    "Map224": [
        {
            "id": "Map224:5,4:0",
            "kind": "door",
            "flagKey": "door_Map224_5_4",
            "targetValue": 2,
            "x": 5,
            "y": 4
        }
    ],
    "Map226": [
        {
            "id": "Map226:4,9:0",
            "kind": "door",
            "flagKey": "door_Map226_4_9",
            "targetValue": 2,
            "x": 4,
            "y": 9
        }
    ],
    "Map227": [
        {
            "id": "Map227:9,2:0",
            "kind": "door",
            "flagKey": "door_Map227_9_2",
            "targetValue": 20,
            "x": 9,
            "y": 2
        }
    ],
    "Map228": [
        {
            "id": "Map228:11,11:0",
            "kind": "door",
            "flagKey": "door_Map228_11_11",
            "targetValue": 6,
            "x": 11,
            "y": 11
        }
    ],
    "Map229": [
        {
            "id": "Map229:6,10:0",
            "kind": "door",
            "flagKey": "door_Map229_6_10",
            "targetValue": 29,
            "x": 6,
            "y": 10
        }
    ],
    "Map230": [
        {
            "id": "Map230:6,4:0",
            "kind": "door",
            "flagKey": "door_Map230_6_4",
            "targetValue": 8,
            "x": 6,
            "y": 4
        }
    ],
    "Map235": [
        {
            "id": "Map235:6,5:0",
            "kind": "door",
            "flagKey": "door_Map235_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map235:6,8:0",
            "kind": "door",
            "flagKey": "door_Map235_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map235:2,4:0",
            "kind": "door",
            "flagKey": "door_Map235_2_4",
            "targetValue": 2,
            "x": 2,
            "y": 4
        }
    ],
    "Map236": [
        {
            "id": "Map236:10,8:0",
            "kind": "door",
            "flagKey": "door_Map236_10_8",
            "targetValue": 2,
            "x": 10,
            "y": 8
        }
    ],
    "Map240": [
        {
            "id": "Map240:6,7:0",
            "kind": "door",
            "flagKey": "door_Map240_6_7",
            "targetValue": 2,
            "x": 6,
            "y": 7
        },
        {
            "id": "Map240:6,3:0",
            "kind": "door",
            "flagKey": "door_Map240_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        }
    ],
    "Map243": [
        {
            "id": "Map243:1,9:0",
            "kind": "door",
            "flagKey": "door_Map243_1_9",
            "targetValue": 2,
            "x": 1,
            "y": 9
        }
    ],
    "Map254": [
        {
            "id": "Map254:5,6:0",
            "kind": "door",
            "flagKey": "door_Map254_5_6",
            "targetValue": 8,
            "x": 5,
            "y": 6
        }
    ],
    "Map256": [
        {
            "id": "Map256:8,9:0",
            "kind": "door",
            "flagKey": "door_Map256_8_9",
            "targetValue": 4,
            "x": 8,
            "y": 9
        }
    ],
    "Map259": [
        {
            "id": "Map259:6,6:0",
            "kind": "door",
            "flagKey": "door_Map259_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map259:6,9:0",
            "kind": "door",
            "flagKey": "door_Map259_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map259:8,3:0",
            "kind": "door",
            "flagKey": "door_Map259_8_3",
            "targetValue": 4,
            "x": 8,
            "y": 3
        }
    ],
    "Map262": [
        {
            "id": "Map262:2,2:0",
            "kind": "door",
            "flagKey": "door_Map262_2_2",
            "targetValue": 16,
            "x": 2,
            "y": 2
        }
    ],
    "Map263": [
        {
            "id": "Map263:11,10:0",
            "kind": "door",
            "flagKey": "door_Map263_11_10",
            "targetValue": 16,
            "x": 11,
            "y": 10
        }
    ],
    "Map264": [
        {
            "id": "Map264:6,11:0",
            "kind": "door",
            "flagKey": "door_Map264_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map268": [
        {
            "id": "Map268:6,5:0",
            "kind": "door",
            "flagKey": "door_Map268_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map268:6,7:0",
            "kind": "door",
            "flagKey": "door_Map268_6_7",
            "targetValue": 32,
            "x": 6,
            "y": 7
        }
    ],
    "Map271": [
        {
            "id": "Map271:11,6:0",
            "kind": "door",
            "flagKey": "door_Map271_11_6",
            "targetValue": 13,
            "x": 11,
            "y": 6
        }
    ],
    "Map272": [
        {
            "id": "Map272:3,6:0",
            "kind": "door",
            "flagKey": "door_Map272_3_6",
            "targetValue": 9,
            "x": 3,
            "y": 6
        }
    ],
    "Map274": [
        {
            "id": "Map274:6,9:0",
            "kind": "door",
            "flagKey": "door_Map274_6_9",
            "targetValue": 8,
            "x": 6,
            "y": 9
        }
    ],
    "Map284": [
        {
            "id": "Map284:10,3:0",
            "kind": "door",
            "flagKey": "door_Map284_10_3",
            "targetValue": 4,
            "x": 10,
            "y": 3
        },
        {
            "id": "Map284:2,3:0",
            "kind": "door",
            "flagKey": "door_Map284_2_3",
            "targetValue": 4,
            "x": 2,
            "y": 3
        }
    ],
    "Map288": [
        {
            "id": "Map288:6,11:0",
            "kind": "door",
            "flagKey": "door_Map288_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map289": [
        {
            "id": "Map289:6,3:0",
            "kind": "door",
            "flagKey": "door_Map289_6_3",
            "targetValue": 4,
            "x": 6,
            "y": 3
        }
    ],
    "Map293": [
        {
            "id": "Map293:1,4:0",
            "kind": "door",
            "flagKey": "door_Map293_1_4",
            "targetValue": 4,
            "x": 1,
            "y": 4
        },
        {
            "id": "Map293:1,7:0",
            "kind": "door",
            "flagKey": "door_Map293_1_7",
            "targetValue": 4,
            "x": 1,
            "y": 7
        },
        {
            "id": "Map293:1,10:0",
            "kind": "door",
            "flagKey": "door_Map293_1_10",
            "targetValue": 4,
            "x": 1,
            "y": 10
        }
    ],
    "Map295": [
        {
            "id": "Map295:6,4:0",
            "kind": "door",
            "flagKey": "door_Map295_6_4",
            "targetValue": 8,
            "x": 6,
            "y": 4
        }
    ],
    "Map299": [
        {
            "id": "Map299:6,3:0",
            "kind": "door",
            "flagKey": "door_Map299_6_3",
            "targetValue": 4,
            "x": 6,
            "y": 3
        }
    ],
    "Map300": [
        {
            "id": "Map300:6,3:0",
            "kind": "door",
            "flagKey": "door_Map300_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map300:6,6:0",
            "kind": "door",
            "flagKey": "door_Map300_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map300:6,9:0",
            "kind": "door",
            "flagKey": "door_Map300_6_9",
            "targetValue": 2,
            "x": 6,
            "y": 9
        }
    ],
    "Map304": [
        {
            "id": "Map304:8,7:0",
            "kind": "door",
            "flagKey": "door_Map304_8_7",
            "targetValue": 2,
            "x": 8,
            "y": 7
        }
    ],
    "Map308": [
        {
            "id": "Map308:11,6:0",
            "kind": "door",
            "flagKey": "door_Map308_11_6",
            "targetValue": 4,
            "x": 11,
            "y": 6
        }
    ],
    "Map309": [
        {
            "id": "Map309:11,9:0",
            "kind": "door",
            "flagKey": "door_Map309_11_9",
            "targetValue": 4,
            "x": 11,
            "y": 9
        },
        {
            "id": "Map309:9,10:0",
            "kind": "door",
            "flagKey": "door_Map309_9_10",
            "targetValue": 4,
            "x": 9,
            "y": 10
        },
        {
            "id": "Map309:7,8:0",
            "kind": "door",
            "flagKey": "door_Map309_7_8",
            "targetValue": 4,
            "x": 7,
            "y": 8
        }
    ],
    "Map310": [
        {
            "id": "Map310:6,7:0",
            "kind": "door",
            "flagKey": "door_Map310_6_7",
            "targetValue": 4,
            "x": 6,
            "y": 7
        }
    ],
    "Map313": [
        {
            "id": "Map313:2,10:0",
            "kind": "door",
            "flagKey": "door_Map313_2_10",
            "targetValue": 4,
            "x": 2,
            "y": 10
        }
    ],
    "Map314": [
        {
            "id": "Map314:6,2:0",
            "kind": "door",
            "flagKey": "door_Map314_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map315": [
        {
            "id": "Map315:6,4:0",
            "kind": "door",
            "flagKey": "door_Map315_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        }
    ],
    "Map318": [
        {
            "id": "Map318:7,6:0",
            "kind": "door",
            "flagKey": "door_Map318_7_6",
            "targetValue": 2,
            "x": 7,
            "y": 6
        }
    ],
    "Map319": [
        {
            "id": "Map319:6,9:0",
            "kind": "door",
            "flagKey": "door_Map319_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map319:6,7:0",
            "kind": "door",
            "flagKey": "door_Map319_6_7",
            "targetValue": 4,
            "x": 6,
            "y": 7
        }
    ],
    "Map322": [
        {
            "id": "Map322:4,7:0",
            "kind": "door",
            "flagKey": "door_Map322_4_7",
            "targetValue": 2,
            "x": 4,
            "y": 7
        }
    ],
    "Map329": [
        {
            "id": "Map329:10,4:0",
            "kind": "door",
            "flagKey": "door_Map329_10_4",
            "targetValue": 4,
            "x": 10,
            "y": 4
        }
    ],
    "Map330": [
        {
            "id": "Map330:2,4:0",
            "kind": "door",
            "flagKey": "door_Map330_2_4",
            "targetValue": 2,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map330:2,8:0",
            "kind": "door",
            "flagKey": "door_Map330_2_8",
            "targetValue": 2,
            "x": 2,
            "y": 8
        },
        {
            "id": "Map330:4,6:0",
            "kind": "door",
            "flagKey": "door_Map330_4_6",
            "targetValue": 8,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map330:6,4:0",
            "kind": "door",
            "flagKey": "door_Map330_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map330:6,8:0",
            "kind": "door",
            "flagKey": "door_Map330_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map330:8,6:0",
            "kind": "door",
            "flagKey": "door_Map330_8_6",
            "targetValue": 8,
            "x": 8,
            "y": 6
        },
        {
            "id": "Map330:10,8:0",
            "kind": "door",
            "flagKey": "door_Map330_10_8",
            "targetValue": 4,
            "x": 10,
            "y": 8
        },
        {
            "id": "Map330:10,4:0",
            "kind": "door",
            "flagKey": "door_Map330_10_4",
            "targetValue": 4,
            "x": 10,
            "y": 4
        }
    ],
    "Map335": [
        {
            "id": "Map335:10,2:0",
            "kind": "door",
            "flagKey": "door_Map335_10_2",
            "targetValue": 2,
            "x": 10,
            "y": 2
        }
    ],
    "Map336": [
        {
            "id": "Map336:2,6:0",
            "kind": "door",
            "flagKey": "door_Map336_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        }
    ],
    "Map337": [
        {
            "id": "Map337:10,9:0",
            "kind": "door",
            "flagKey": "door_Map337_10_9",
            "targetValue": 2,
            "x": 10,
            "y": 9
        },
        {
            "id": "Map337:6,9:0",
            "kind": "door",
            "flagKey": "door_Map337_6_9",
            "targetValue": 2,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map337:1,3:0",
            "kind": "door",
            "flagKey": "door_Map337_1_3",
            "targetValue": 2,
            "x": 1,
            "y": 3
        }
    ],
    "Map338": [
        {
            "id": "Map338:6,2:0",
            "kind": "door",
            "flagKey": "door_Map338_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map340": [
        {
            "id": "Map340:6,4:0",
            "kind": "door",
            "flagKey": "door_Map340_6_4",
            "targetValue": 4,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map340:6,6:0",
            "kind": "door",
            "flagKey": "door_Map340_6_6",
            "targetValue": 4,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map340:6,1:0",
            "kind": "door",
            "flagKey": "door_Map340_6_1",
            "targetValue": 1,
            "x": 6,
            "y": 1
        }
    ],
    "Map343": [
        {
            "id": "Map343:4,7:0",
            "kind": "door",
            "flagKey": "door_Map343_4_7",
            "targetValue": 2,
            "x": 4,
            "y": 7
        },
        {
            "id": "Map343:2,8:0",
            "kind": "door",
            "flagKey": "door_Map343_2_8",
            "targetValue": 2,
            "x": 2,
            "y": 8
        }
    ],
    "Map352": [
        {
            "id": "Map352:2,3:0",
            "kind": "door",
            "flagKey": "door_Map352_2_3",
            "targetValue": 2,
            "x": 2,
            "y": 3
        },
        {
            "id": "Map352:6,4:0",
            "kind": "door",
            "flagKey": "door_Map352_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map352:10,3:0",
            "kind": "door",
            "flagKey": "door_Map352_10_3",
            "targetValue": 2,
            "x": 10,
            "y": 3
        }
    ],
    "Map354": [
        {
            "id": "Map354:4,6:0",
            "kind": "door",
            "flagKey": "door_Map354_4_6",
            "targetValue": 2,
            "x": 4,
            "y": 6
        }
    ],
    "Map367": [
        {
            "id": "Map367:6,4:0",
            "kind": "door",
            "flagKey": "door_Map367_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map367:8,10:0",
            "kind": "door",
            "flagKey": "door_Map367_8_10",
            "targetValue": 4,
            "x": 8,
            "y": 10
        }
    ],
    "Map368": [
        {
            "id": "Map368:6,7:0",
            "kind": "door",
            "flagKey": "door_Map368_6_7",
            "targetValue": 4,
            "x": 6,
            "y": 7
        }
    ],
    "Map369": [
        {
            "id": "Map369:6,8:0",
            "kind": "door",
            "flagKey": "door_Map369_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        }
    ],
    "Map370": [
        {
            "id": "Map370:6,6:0",
            "kind": "door",
            "flagKey": "door_Map370_6_6",
            "targetValue": 6,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map370:6,9:0",
            "kind": "door",
            "flagKey": "door_Map370_6_9",
            "targetValue": 6,
            "x": 6,
            "y": 9
        }
    ],
    "Map376": [
        {
            "id": "Map376:4,6:0",
            "kind": "door",
            "flagKey": "door_Map376_4_6",
            "targetValue": 3,
            "x": 4,
            "y": 6
        }
    ],
    "Map378": [
        {
            "id": "Map378:6,2:0",
            "kind": "door",
            "flagKey": "door_Map378_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map379": [
        {
            "id": "Map379:6,5:0",
            "kind": "door",
            "flagKey": "door_Map379_6_5",
            "targetValue": 4,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map379:6,8:0",
            "kind": "door",
            "flagKey": "door_Map379_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map379:6,11:0",
            "kind": "door",
            "flagKey": "door_Map379_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map380": [
        {
            "id": "Map380:6,5:0",
            "kind": "door",
            "flagKey": "door_Map380_6_5",
            "targetValue": 16,
            "x": 6,
            "y": 5
        }
    ],
    "Map383": [
        {
            "id": "Map383:7,6:0",
            "kind": "door",
            "flagKey": "door_Map383_7_6",
            "targetValue": 2,
            "x": 7,
            "y": 6
        },
        {
            "id": "Map383:7,3:0",
            "kind": "door",
            "flagKey": "door_Map383_7_3",
            "targetValue": 2,
            "x": 7,
            "y": 3
        }
    ],
    "Map384": [
        {
            "id": "Map384:10,5:0",
            "kind": "door",
            "flagKey": "door_Map384_10_5",
            "targetValue": 2,
            "x": 10,
            "y": 5
        },
        {
            "id": "Map384:5,5:0",
            "kind": "door",
            "flagKey": "door_Map384_5_5",
            "targetValue": 4,
            "x": 5,
            "y": 5
        },
        {
            "id": "Map384:9,11:0",
            "kind": "door",
            "flagKey": "door_Map384_9_11",
            "targetValue": 4,
            "x": 9,
            "y": 11
        }
    ],
    "Map385": [
        {
            "id": "Map385:2,7:0",
            "kind": "door",
            "flagKey": "door_Map385_2_7",
            "targetValue": 4,
            "x": 2,
            "y": 7
        },
        {
            "id": "Map385:10,7:0",
            "kind": "door",
            "flagKey": "door_Map385_10_7",
            "targetValue": 4,
            "x": 10,
            "y": 7
        },
        {
            "id": "Map385:2,4:0",
            "kind": "door",
            "flagKey": "door_Map385_2_4",
            "targetValue": 4,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map385:10,4:0",
            "kind": "door",
            "flagKey": "door_Map385_10_4",
            "targetValue": 4,
            "x": 10,
            "y": 4
        }
    ],
    "Map386": [
        {
            "id": "Map386:4,2:0",
            "kind": "door",
            "flagKey": "door_Map386_4_2",
            "targetValue": 2,
            "x": 4,
            "y": 2
        },
        {
            "id": "Map386:8,2:0",
            "kind": "door",
            "flagKey": "door_Map386_8_2",
            "targetValue": 2,
            "x": 8,
            "y": 2
        },
        {
            "id": "Map386:4,6:0",
            "kind": "door",
            "flagKey": "door_Map386_4_6",
            "targetValue": 2,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map386:8,6:0",
            "kind": "door",
            "flagKey": "door_Map386_8_6",
            "targetValue": 2,
            "x": 8,
            "y": 6
        },
        {
            "id": "Map386:4,10:0",
            "kind": "door",
            "flagKey": "door_Map386_4_10",
            "targetValue": 2,
            "x": 4,
            "y": 10
        },
        {
            "id": "Map386:8,10:0",
            "kind": "door",
            "flagKey": "door_Map386_8_10",
            "targetValue": 2,
            "x": 8,
            "y": 10
        }
    ],
    "Map387": [
        {
            "id": "Map387:7,2:0",
            "kind": "door",
            "flagKey": "door_Map387_7_2",
            "targetValue": 2,
            "x": 7,
            "y": 2
        },
        {
            "id": "Map387:7,4:0",
            "kind": "door",
            "flagKey": "door_Map387_7_4",
            "targetValue": 2,
            "x": 7,
            "y": 4
        }
    ],
    "Map390": [
        {
            "id": "Map390:6,4:0",
            "kind": "door",
            "flagKey": "door_Map390_6_4",
            "targetValue": 6,
            "x": 6,
            "y": 4
        }
    ],
    "Map397": [
        {
            "id": "Map397:7,4:0",
            "kind": "door",
            "flagKey": "door_Map397_7_4",
            "targetValue": 4,
            "x": 7,
            "y": 4
        }
    ],
    "Map399": [
        {
            "id": "Map399:6,2:0",
            "kind": "door",
            "flagKey": "door_Map399_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        },
        {
            "id": "Map399:6,4:0",
            "kind": "door",
            "flagKey": "door_Map399_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map399:6,6:0",
            "kind": "door",
            "flagKey": "door_Map399_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map399:6,8:0",
            "kind": "door",
            "flagKey": "door_Map399_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map399:6,10:0",
            "kind": "door",
            "flagKey": "door_Map399_6_10",
            "targetValue": 2,
            "x": 6,
            "y": 10
        }
    ],
    "Map404": [
        {
            "id": "Map404:10,8:0",
            "kind": "door",
            "flagKey": "door_Map404_10_8",
            "targetValue": 4,
            "x": 10,
            "y": 8
        }
    ],
    "Map406": [
        {
            "id": "Map406:4,2:0",
            "kind": "door",
            "flagKey": "door_Map406_4_2",
            "targetValue": 2,
            "x": 4,
            "y": 2
        }
    ],
    "Map407": [
        {
            "id": "Map407:10,3:0",
            "kind": "door",
            "flagKey": "door_Map407_10_3",
            "targetValue": 4,
            "x": 10,
            "y": 3
        }
    ],
    "Map409": [
        {
            "id": "Map409:1,12:0",
            "kind": "door",
            "flagKey": "door_Map409_1_12",
            "targetValue": 2,
            "x": 1,
            "y": 12
        }
    ],
    "Map419": [
        {
            "id": "Map419:11,7:0",
            "kind": "door",
            "flagKey": "door_Map419_11_7",
            "targetValue": 4,
            "x": 11,
            "y": 7
        },
        {
            "id": "Map419:7,5:0",
            "kind": "door",
            "flagKey": "door_Map419_7_5",
            "targetValue": 2,
            "x": 7,
            "y": 5
        }
    ],
    "Map421": [
        {
            "id": "Map421:6,4:0",
            "kind": "door",
            "flagKey": "door_Map421_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map421:6,8:0",
            "kind": "door",
            "flagKey": "door_Map421_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        }
    ],
    "Map422": [
        {
            "id": "Map422:6,4:0",
            "kind": "door",
            "flagKey": "door_Map422_6_4",
            "targetValue": 8,
            "x": 6,
            "y": 4
        }
    ],
    "Map425": [
        {
            "id": "Map425:6,3:0",
            "kind": "door",
            "flagKey": "door_Map425_6_3",
            "targetValue": 4,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map425:6,9:0",
            "kind": "door",
            "flagKey": "door_Map425_6_9",
            "targetValue": 4,
            "x": 6,
            "y": 9
        }
    ],
    "Map428": [
        {
            "id": "Map428:3,4:0",
            "kind": "door",
            "flagKey": "door_Map428_3_4",
            "targetValue": 4,
            "x": 3,
            "y": 4
        }
    ],
    "Map433": [
        {
            "id": "Map433:4,5:0",
            "kind": "door",
            "flagKey": "door_Map433_4_5",
            "targetValue": 2,
            "x": 4,
            "y": 5
        },
        {
            "id": "Map433:8,5:0",
            "kind": "door",
            "flagKey": "door_Map433_8_5",
            "targetValue": 2,
            "x": 8,
            "y": 5
        },
        {
            "id": "Map433:6,3:0",
            "kind": "door",
            "flagKey": "door_Map433_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        }
    ],
    "Map438": [
        {
            "id": "Map438:9,5:0",
            "kind": "door",
            "flagKey": "door_Map438_9_5",
            "targetValue": 4,
            "x": 9,
            "y": 5
        },
        {
            "id": "Map438:3,2:0",
            "kind": "door",
            "flagKey": "door_Map438_3_2",
            "targetValue": 4,
            "x": 3,
            "y": 2
        }
    ],
    "Map440": [
        {
            "id": "Map440:6,5:0",
            "kind": "door",
            "flagKey": "door_Map440_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        }
    ],
    "Map441": [
        {
            "id": "Map441:6,2:0",
            "kind": "door",
            "flagKey": "door_Map441_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map445": [
        {
            "id": "Map445:9,3:0",
            "kind": "door",
            "flagKey": "door_Map445_9_3",
            "targetValue": 2,
            "x": 9,
            "y": 3
        }
    ],
    "Map446": [
        {
            "id": "Map446:2,8:0",
            "kind": "door",
            "flagKey": "door_Map446_2_8",
            "targetValue": 4,
            "x": 2,
            "y": 8
        },
        {
            "id": "Map446:2,4:0",
            "kind": "door",
            "flagKey": "door_Map446_2_4",
            "targetValue": 2,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map446:8,10:0",
            "kind": "door",
            "flagKey": "door_Map446_8_10",
            "targetValue": 2,
            "x": 8,
            "y": 10
        },
        {
            "id": "Map446:6,4:0",
            "kind": "door",
            "flagKey": "door_Map446_6_4",
            "targetValue": 3,
            "x": 6,
            "y": 4
        }
    ],
    "Map447": [
        {
            "id": "Map447:6,8:0",
            "kind": "door",
            "flagKey": "door_Map447_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        }
    ],
    "Map448": [
        {
            "id": "Map448:6,8:0",
            "kind": "door",
            "flagKey": "door_Map448_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        }
    ],
    "Map449": [
        {
            "id": "Map449:6,3:0",
            "kind": "door",
            "flagKey": "door_Map449_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map449:6,6:0",
            "kind": "door",
            "flagKey": "door_Map449_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map449:6,9:0",
            "kind": "door",
            "flagKey": "door_Map449_6_9",
            "targetValue": 2,
            "x": 6,
            "y": 9
        }
    ],
    "Map452": [
        {
            "id": "Map452:9,10:0",
            "kind": "door",
            "flagKey": "door_Map452_9_10",
            "targetValue": 3,
            "x": 9,
            "y": 10
        }
    ],
    "Map453": [
        {
            "id": "Map453:2,5:0",
            "kind": "door",
            "flagKey": "door_Map453_2_5",
            "targetValue": 2,
            "x": 2,
            "y": 5
        },
        {
            "id": "Map453:2,3:0",
            "kind": "door",
            "flagKey": "door_Map453_2_3",
            "targetValue": 2,
            "x": 2,
            "y": 3
        },
        {
            "id": "Map453:11,4:0",
            "kind": "door",
            "flagKey": "door_Map453_11_4",
            "targetValue": 2,
            "x": 11,
            "y": 4
        }
    ],
    "Map454": [
        {
            "id": "Map454:2,9:0",
            "kind": "door",
            "flagKey": "door_Map454_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        },
        {
            "id": "Map454:2,6:0",
            "kind": "door",
            "flagKey": "door_Map454_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        }
    ],
    "Map456": [
        {
            "id": "Map456:2,7:0",
            "kind": "door",
            "flagKey": "door_Map456_2_7",
            "targetValue": 2,
            "x": 2,
            "y": 7
        },
        {
            "id": "Map456:2,9:0",
            "kind": "door",
            "flagKey": "door_Map456_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        },
        {
            "id": "Map456:6,7:0",
            "kind": "door",
            "flagKey": "door_Map456_6_7",
            "targetValue": 2,
            "x": 6,
            "y": 7
        },
        {
            "id": "Map456:6,9:0",
            "kind": "door",
            "flagKey": "door_Map456_6_9",
            "targetValue": 2,
            "x": 6,
            "y": 9
        }
    ],
    "Map457": [
        {
            "id": "Map457:6,9:0",
            "kind": "door",
            "flagKey": "door_Map457_6_9",
            "targetValue": 51,
            "x": 6,
            "y": 9
        }
    ],
    "Map466": [
        {
            "id": "Map466:6,3:0",
            "kind": "door",
            "flagKey": "door_Map466_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        }
    ],
    "Map467": [
        {
            "id": "Map467:6,5:0",
            "kind": "door",
            "flagKey": "door_Map467_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        },
        {
            "id": "Map467:2,7:0",
            "kind": "door",
            "flagKey": "door_Map467_2_7",
            "targetValue": 4,
            "x": 2,
            "y": 7
        },
        {
            "id": "Map467:10,7:0",
            "kind": "door",
            "flagKey": "door_Map467_10_7",
            "targetValue": 4,
            "x": 10,
            "y": 7
        },
        {
            "id": "Map467:2,10:0",
            "kind": "door",
            "flagKey": "door_Map467_2_10",
            "targetValue": 2,
            "x": 2,
            "y": 10
        },
        {
            "id": "Map467:10,10:0",
            "kind": "door",
            "flagKey": "door_Map467_10_10",
            "targetValue": 2,
            "x": 10,
            "y": 10
        }
    ],
    "Map469": [
        {
            "id": "Map469:6,8:0",
            "kind": "door",
            "flagKey": "door_Map469_6_8",
            "targetValue": 2,
            "x": 6,
            "y": 8
        }
    ],
    "Map470": [
        {
            "id": "Map470:6,2:0",
            "kind": "door",
            "flagKey": "door_Map470_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map472": [
        {
            "id": "Map472:6,4:0",
            "kind": "door",
            "flagKey": "door_Map472_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        }
    ],
    "Map473": [
        {
            "id": "Map473:6,5:0",
            "kind": "door",
            "flagKey": "door_Map473_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        }
    ],
    "Map475": [
        {
            "id": "Map475:4,10:0",
            "kind": "door",
            "flagKey": "door_Map475_4_10",
            "targetValue": 4,
            "x": 4,
            "y": 10
        }
    ],
    "Map478": [
        {
            "id": "Map478:6,8:0",
            "kind": "door",
            "flagKey": "door_Map478_6_8",
            "targetValue": 6,
            "x": 6,
            "y": 8
        }
    ],
    "Map479": [
        {
            "id": "Map479:6,11:0",
            "kind": "door",
            "flagKey": "door_Map479_6_11",
            "targetValue": 4,
            "x": 6,
            "y": 11
        }
    ],
    "Map481": [
        {
            "id": "Map481:6,4:0",
            "kind": "door",
            "flagKey": "door_Map481_6_4",
            "targetValue": 6,
            "x": 6,
            "y": 4
        }
    ],
    "Map484": [
        {
            "id": "Map484:8,10:0",
            "kind": "door",
            "flagKey": "door_Map484_8_10",
            "targetValue": 2,
            "x": 8,
            "y": 10
        }
    ],
    "Map486": [
        {
            "id": "Map486:2,6:0",
            "kind": "door",
            "flagKey": "door_Map486_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        },
        {
            "id": "Map486:2,3:0",
            "kind": "door",
            "flagKey": "door_Map486_2_3",
            "targetValue": 2,
            "x": 2,
            "y": 3
        }
    ],
    "Map488": [
        {
            "id": "Map488:9,11:0",
            "kind": "door",
            "flagKey": "door_Map488_9_11",
            "targetValue": 2,
            "x": 9,
            "y": 11
        },
        {
            "id": "Map488:2,11:0",
            "kind": "door",
            "flagKey": "door_Map488_2_11",
            "targetValue": 2,
            "x": 2,
            "y": 11
        },
        {
            "id": "Map488:6,4:0",
            "kind": "door",
            "flagKey": "door_Map488_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        }
    ],
    "Map489": [
        {
            "id": "Map489:6,8:0",
            "kind": "door",
            "flagKey": "door_Map489_6_8",
            "targetValue": 16,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map489:6,5:0",
            "kind": "door",
            "flagKey": "door_Map489_6_5",
            "targetValue": 2,
            "x": 6,
            "y": 5
        }
    ],
    "Map491": [
        {
            "id": "Map491:10,3:0",
            "kind": "door",
            "flagKey": "door_Map491_10_3",
            "targetValue": 2,
            "x": 10,
            "y": 3
        },
        {
            "id": "Map491:2,9:0",
            "kind": "door",
            "flagKey": "door_Map491_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        },
        {
            "id": "Map491:2,6:0",
            "kind": "door",
            "flagKey": "door_Map491_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        },
        {
            "id": "Map491:2,3:0",
            "kind": "door",
            "flagKey": "door_Map491_2_3",
            "targetValue": 2,
            "x": 2,
            "y": 3
        },
        {
            "id": "Map491:10,6:0",
            "kind": "door",
            "flagKey": "door_Map491_10_6",
            "targetValue": 2,
            "x": 10,
            "y": 6
        },
        {
            "id": "Map491:10,9:0",
            "kind": "door",
            "flagKey": "door_Map491_10_9",
            "targetValue": 2,
            "x": 10,
            "y": 9
        }
    ],
    "Map494": [
        {
            "id": "Map494:6,4:0",
            "kind": "door",
            "flagKey": "door_Map494_6_4",
            "targetValue": 4,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map494:6,6:0",
            "kind": "door",
            "flagKey": "door_Map494_6_6",
            "targetValue": 4,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map494:6,8:0",
            "kind": "door",
            "flagKey": "door_Map494_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map494:6,10:0",
            "kind": "door",
            "flagKey": "door_Map494_6_10",
            "targetValue": 2,
            "x": 6,
            "y": 10
        }
    ],
    "Map503": [
        {
            "id": "Map503:6,6:0",
            "kind": "door",
            "flagKey": "door_Map503_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map503:6,4:0",
            "kind": "door",
            "flagKey": "door_Map503_6_4",
            "targetValue": 2,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map503:6,2:0",
            "kind": "door",
            "flagKey": "door_Map503_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        },
        {
            "id": "Map503:10,6:0",
            "kind": "door",
            "flagKey": "door_Map503_10_6",
            "targetValue": 2,
            "x": 10,
            "y": 6
        },
        {
            "id": "Map503:10,4:0",
            "kind": "door",
            "flagKey": "door_Map503_10_4",
            "targetValue": 2,
            "x": 10,
            "y": 4
        },
        {
            "id": "Map503:10,2:0",
            "kind": "door",
            "flagKey": "door_Map503_10_2",
            "targetValue": 2,
            "x": 10,
            "y": 2
        },
        {
            "id": "Map503:2,6:0",
            "kind": "door",
            "flagKey": "door_Map503_2_6",
            "targetValue": 2,
            "x": 2,
            "y": 6
        },
        {
            "id": "Map503:2,4:0",
            "kind": "door",
            "flagKey": "door_Map503_2_4",
            "targetValue": 2,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map503:2,2:0",
            "kind": "door",
            "flagKey": "door_Map503_2_2",
            "targetValue": 2,
            "x": 2,
            "y": 2
        }
    ],
    "Map504": [
        {
            "id": "Map504:4,8:0",
            "kind": "door",
            "flagKey": "door_Map504_4_8",
            "targetValue": 2,
            "x": 4,
            "y": 8
        },
        {
            "id": "Map504:4,10:0",
            "kind": "door",
            "flagKey": "door_Map504_4_10",
            "targetValue": 2,
            "x": 4,
            "y": 10
        },
        {
            "id": "Map504:2,4:0",
            "kind": "door",
            "flagKey": "door_Map504_2_4",
            "targetValue": 4,
            "x": 2,
            "y": 4
        }
    ],
    "Map507": [
        {
            "id": "Map507:6,9:0",
            "kind": "door",
            "flagKey": "door_Map507_6_9",
            "targetValue": 2,
            "x": 6,
            "y": 9
        },
        {
            "id": "Map507:2,11:0",
            "kind": "door",
            "flagKey": "door_Map507_2_11",
            "targetValue": 2,
            "x": 2,
            "y": 11
        },
        {
            "id": "Map507:10,11:0",
            "kind": "door",
            "flagKey": "door_Map507_10_11",
            "targetValue": 2,
            "x": 10,
            "y": 11
        },
        {
            "id": "Map507:10,8:0",
            "kind": "door",
            "flagKey": "door_Map507_10_8",
            "targetValue": 3,
            "x": 10,
            "y": 8
        },
        {
            "id": "Map507:1,5:0",
            "kind": "door",
            "flagKey": "door_Map507_1_5",
            "targetValue": 2,
            "x": 1,
            "y": 5
        },
        {
            "id": "Map507:4,6:0",
            "kind": "door",
            "flagKey": "door_Map507_4_6",
            "targetValue": 2,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map507:7,5:0",
            "kind": "door",
            "flagKey": "door_Map507_7_5",
            "targetValue": 4,
            "x": 7,
            "y": 5
        },
        {
            "id": "Map507:11,4:0",
            "kind": "door",
            "flagKey": "door_Map507_11_4",
            "targetValue": 2,
            "x": 11,
            "y": 4
        },
        {
            "id": "Map507:9,2:0",
            "kind": "door",
            "flagKey": "door_Map507_9_2",
            "targetValue": 1,
            "x": 9,
            "y": 2
        },
        {
            "id": "Map507:4,3:0",
            "kind": "door",
            "flagKey": "door_Map507_4_3",
            "targetValue": 3,
            "x": 4,
            "y": 3
        }
    ],
    "Map509": [
        {
            "id": "Map509:4,6:0",
            "kind": "door",
            "flagKey": "door_Map509_4_6",
            "targetValue": 6,
            "x": 4,
            "y": 6
        },
        {
            "id": "Map509:8,6:0",
            "kind": "door",
            "flagKey": "door_Map509_8_6",
            "targetValue": 6,
            "x": 8,
            "y": 6
        },
        {
            "id": "Map509:6,6:0",
            "kind": "door",
            "flagKey": "door_Map509_6_6",
            "targetValue": 6,
            "x": 6,
            "y": 6
        }
    ],
    "Map515": [
        {
            "id": "Map515:6,3:0",
            "kind": "door",
            "flagKey": "door_Map515_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map515:6,6:0",
            "kind": "door",
            "flagKey": "door_Map515_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map515:6,10:0",
            "kind": "door",
            "flagKey": "door_Map515_6_10",
            "targetValue": 4,
            "x": 6,
            "y": 10
        }
    ],
    "Map517": [
        {
            "id": "Map517:4,2:0",
            "kind": "door",
            "flagKey": "door_Map517_4_2",
            "targetValue": 2,
            "x": 4,
            "y": 2
        },
        {
            "id": "Map517:8,2:0",
            "kind": "door",
            "flagKey": "door_Map517_8_2",
            "targetValue": 2,
            "x": 8,
            "y": 2
        }
    ],
    "Map520": [
        {
            "id": "Map520:6,3:0",
            "kind": "door",
            "flagKey": "door_Map520_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map520:3,3:0",
            "kind": "door",
            "flagKey": "door_Map520_3_3",
            "targetValue": 6,
            "x": 3,
            "y": 3
        },
        {
            "id": "Map520:9,3:0",
            "kind": "door",
            "flagKey": "door_Map520_9_3",
            "targetValue": 6,
            "x": 9,
            "y": 3
        }
    ],
    "Map522": [
        {
            "id": "Map522:2,9:0",
            "kind": "door",
            "flagKey": "door_Map522_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        }
    ],
    "Map524": [
        {
            "id": "Map524:6,3:0",
            "kind": "door",
            "flagKey": "door_Map524_6_3",
            "targetValue": 4,
            "x": 6,
            "y": 3
        }
    ],
    "Map525": [
        {
            "id": "Map525:6,6:0",
            "kind": "door",
            "flagKey": "door_Map525_6_6",
            "targetValue": 60,
            "x": 6,
            "y": 6
        }
    ],
    "Map526": [
        {
            "id": "Map526:6,2:0",
            "kind": "door",
            "flagKey": "door_Map526_6_2",
            "targetValue": 8,
            "x": 6,
            "y": 2
        },
        {
            "id": "Map526:6,4:0",
            "kind": "door",
            "flagKey": "door_Map526_6_4",
            "targetValue": 8,
            "x": 6,
            "y": 4
        },
        {
            "id": "Map526:6,6:0",
            "kind": "door",
            "flagKey": "door_Map526_6_6",
            "targetValue": 8,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map526:6,8:0",
            "kind": "door",
            "flagKey": "door_Map526_6_8",
            "targetValue": 8,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map526:6,10:0",
            "kind": "door",
            "flagKey": "door_Map526_6_10",
            "targetValue": 8,
            "x": 6,
            "y": 10
        }
    ],
    "Map528": [
        {
            "id": "Map528:3,2:0",
            "kind": "door",
            "flagKey": "door_Map528_3_2",
            "targetValue": 2,
            "x": 3,
            "y": 2
        },
        {
            "id": "Map528:3,6:0",
            "kind": "door",
            "flagKey": "door_Map528_3_6",
            "targetValue": 2,
            "x": 3,
            "y": 6
        },
        {
            "id": "Map528:6,2:0",
            "kind": "door",
            "flagKey": "door_Map528_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        },
        {
            "id": "Map528:6,6:0",
            "kind": "door",
            "flagKey": "door_Map528_6_6",
            "targetValue": 2,
            "x": 6,
            "y": 6
        },
        {
            "id": "Map528:9,6:0",
            "kind": "door",
            "flagKey": "door_Map528_9_6",
            "targetValue": 2,
            "x": 9,
            "y": 6
        },
        {
            "id": "Map528:9,2:0",
            "kind": "door",
            "flagKey": "door_Map528_9_2",
            "targetValue": 2,
            "x": 9,
            "y": 2
        },
        {
            "id": "Map528:11,4:0",
            "kind": "door",
            "flagKey": "door_Map528_11_4",
            "targetValue": 2,
            "x": 11,
            "y": 4
        }
    ],
    "Map531": [
        {
            "id": "Map531:2,8:0",
            "kind": "door",
            "flagKey": "door_Map531_2_8",
            "targetValue": 2,
            "x": 2,
            "y": 8
        },
        {
            "id": "Map531:10,8:0",
            "kind": "door",
            "flagKey": "door_Map531_10_8",
            "targetValue": 2,
            "x": 10,
            "y": 8
        }
    ],
    "Map533": [
        {
            "id": "Map533:6,6:0",
            "kind": "door",
            "flagKey": "door_Map533_6_6",
            "targetValue": 4,
            "x": 6,
            "y": 6
        }
    ],
    "Map542": [
        {
            "id": "Map542:6,10:0",
            "kind": "door",
            "flagKey": "door_Map542_6_10",
            "targetValue": 2,
            "x": 6,
            "y": 10
        }
    ],
    "Map543": [
        {
            "id": "Map543:2,4:0",
            "kind": "door",
            "flagKey": "door_Map543_2_4",
            "targetValue": 2,
            "x": 2,
            "y": 4
        },
        {
            "id": "Map543:2,2:0",
            "kind": "door",
            "flagKey": "door_Map543_2_2",
            "targetValue": 2,
            "x": 2,
            "y": 2
        }
    ],
    "Map544": [
        {
            "id": "Map544:8,4:0",
            "kind": "door",
            "flagKey": "door_Map544_8_4",
            "targetValue": 2,
            "x": 8,
            "y": 4
        }
    ],
    "Map545": [
        {
            "id": "Map545:8,8:0",
            "kind": "door",
            "flagKey": "door_Map545_8_8",
            "targetValue": 2,
            "x": 8,
            "y": 8
        }
    ],
    "Map546": [
        {
            "id": "Map546:6,2:0",
            "kind": "door",
            "flagKey": "door_Map546_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map547": [
        {
            "id": "Map547:3,6:0",
            "kind": "door",
            "flagKey": "door_Map547_3_6",
            "targetValue": 4,
            "x": 3,
            "y": 6
        },
        {
            "id": "Map547:2,10:0",
            "kind": "door",
            "flagKey": "door_Map547_2_10",
            "targetValue": 4,
            "x": 2,
            "y": 10
        }
    ],
    "Map549": [
        {
            "id": "Map549:6,3:0",
            "kind": "door",
            "flagKey": "door_Map549_6_3",
            "targetValue": 12,
            "x": 6,
            "y": 3
        },
        {
            "id": "Map549:6,7:0",
            "kind": "door",
            "flagKey": "door_Map549_6_7",
            "targetValue": 6,
            "x": 6,
            "y": 7
        }
    ],
    "Map556": [
        {
            "id": "Map556:6,3:0",
            "kind": "door",
            "flagKey": "door_Map556_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        }
    ],
    "Map557": [
        {
            "id": "Map557:2,9:0",
            "kind": "door",
            "flagKey": "door_Map557_2_9",
            "targetValue": 2,
            "x": 2,
            "y": 9
        },
        {
            "id": "Map557:10,4:0",
            "kind": "door",
            "flagKey": "door_Map557_10_4",
            "targetValue": 2,
            "x": 10,
            "y": 4
        }
    ],
    "Map559": [
        {
            "id": "Map559:6,5:0",
            "kind": "door",
            "flagKey": "door_Map559_6_5",
            "targetValue": 51,
            "x": 6,
            "y": 5
        }
    ],
    "Map563": [
        {
            "id": "Map563:8,2:0",
            "kind": "door",
            "flagKey": "door_Map563_8_2",
            "targetValue": 2,
            "x": 8,
            "y": 2
        },
        {
            "id": "Map563:4,2:0",
            "kind": "door",
            "flagKey": "door_Map563_4_2",
            "targetValue": 2,
            "x": 4,
            "y": 2
        },
        {
            "id": "Map563:5,8:0",
            "kind": "door",
            "flagKey": "door_Map563_5_8",
            "targetValue": 2,
            "x": 5,
            "y": 8
        },
        {
            "id": "Map563:9,8:0",
            "kind": "door",
            "flagKey": "door_Map563_9_8",
            "targetValue": 2,
            "x": 9,
            "y": 8
        }
    ],
    "Map565": [
        {
            "id": "Map565:6,3:0",
            "kind": "door",
            "flagKey": "door_Map565_6_3",
            "targetValue": 2,
            "x": 6,
            "y": 3
        }
    ],
    "Map566": [
        {
            "id": "Map566:10,6:0",
            "kind": "door",
            "flagKey": "door_Map566_10_6",
            "targetValue": 2,
            "x": 10,
            "y": 6
        },
        {
            "id": "Map566:10,9:0",
            "kind": "door",
            "flagKey": "door_Map566_10_9",
            "targetValue": 2,
            "x": 10,
            "y": 9
        },
        {
            "id": "Map566:6,8:0",
            "kind": "door",
            "flagKey": "door_Map566_6_8",
            "targetValue": 4,
            "x": 6,
            "y": 8
        },
        {
            "id": "Map566:2,8:0",
            "kind": "door",
            "flagKey": "door_Map566_2_8",
            "targetValue": 4,
            "x": 2,
            "y": 8
        }
    ],
    "Map568": [
        {
            "id": "Map568:6,7:0",
            "kind": "door",
            "flagKey": "door_Map568_6_7",
            "targetValue": 4,
            "x": 6,
            "y": 7
        }
    ],
    "Map574": [
        {
            "id": "Map574:8,5:0",
            "kind": "door",
            "flagKey": "door_Map574_8_5",
            "targetValue": 1,
            "x": 8,
            "y": 5
        },
        {
            "id": "Map574:3,5:0",
            "kind": "door",
            "flagKey": "door_Map574_3_5",
            "targetValue": 2,
            "x": 3,
            "y": 5
        },
        {
            "id": "Map574:8,7:0",
            "kind": "door",
            "flagKey": "door_Map574_8_7",
            "targetValue": 2,
            "x": 8,
            "y": 7
        },
        {
            "id": "Map574:3,8:0",
            "kind": "door",
            "flagKey": "door_Map574_3_8",
            "targetValue": 2,
            "x": 3,
            "y": 8
        }
    ],
    "Map577": [
        {
            "id": "Map577:6,2:0",
            "kind": "door",
            "flagKey": "door_Map577_6_2",
            "targetValue": 2,
            "x": 6,
            "y": 2
        }
    ],
    "Map578": [
        {
            "id": "Map578:6,3:0",
            "kind": "door",
            "flagKey": "door_Map578_6_3",
            "targetValue": 10,
            "x": 6,
            "y": 3
        }
    ],
    "Map581": [
        {
            "id": "Map581:1,12:0",
            "kind": "door",
            "flagKey": "door_Map581_1_12",
            "targetValue": 25,
            "x": 1,
            "y": 12
        }
    ],
    "Map582": [
        {
            "id": "Map582:1,12:0",
            "kind": "door",
            "flagKey": "door_Map582_1_12",
            "targetValue": 20,
            "x": 1,
            "y": 12
        }
    ],
    "Map583": [
        {
            "id": "Map583:1,0:0",
            "kind": "door",
            "flagKey": "door_Map583_1_0",
            "targetValue": 22,
            "x": 1,
            "y": 0
        }
    ],
    "Map584": [
        {
            "id": "Map584:9,11:0",
            "kind": "door",
            "flagKey": "door_Map584_9_11",
            "targetValue": 24,
            "x": 9,
            "y": 11
        }
    ],
    "Map585": [
        {
            "id": "Map585:6,4:0",
            "kind": "door",
            "flagKey": "door_Map585_6_4",
            "targetValue": 11,
            "x": 6,
            "y": 4
        }
    ],
    "Map586": [
        {
            "id": "Map586:1,6:0",
            "kind": "door",
            "flagKey": "door_Map586_1_6",
            "targetValue": 19,
            "x": 1,
            "y": 6
        }
    ],
    "Map587": [
        {
            "id": "Map587:6,1:0",
            "kind": "door",
            "flagKey": "door_Map587_6_1",
            "targetValue": 17,
            "x": 6,
            "y": 1
        }
    ],
    "Map588": [
        {
            "id": "Map588:6,11:0",
            "kind": "door",
            "flagKey": "door_Map588_6_11",
            "targetValue": 14,
            "x": 6,
            "y": 11
        }
    ],
    "Map589": [
        {
            "id": "Map589:6,4:0",
            "kind": "door",
            "flagKey": "door_Map589_6_4",
            "targetValue": 13,
            "x": 6,
            "y": 4
        }
    ],
    "Map591": [
        {
            "id": "Map591:12,11:0",
            "kind": "door",
            "flagKey": "door_Map591_12_11",
            "targetValue": 26,
            "x": 12,
            "y": 11
        }
    ],
    "Map592": [
        {
            "id": "Map592:12,11:0",
            "kind": "door",
            "flagKey": "door_Map592_12_11",
            "targetValue": 24,
            "x": 12,
            "y": 11
        }
    ],
    "Map593": [
        {
            "id": "Map593:9,11:0",
            "kind": "door",
            "flagKey": "door_Map593_9_11",
            "targetValue": 27,
            "x": 9,
            "y": 11
        }
    ],
    "Map594": [
        {
            "id": "Map594:11,12:0",
            "kind": "door",
            "flagKey": "door_Map594_11_12",
            "targetValue": 23,
            "x": 11,
            "y": 12
        }
    ],
    "Map595": [
        {
            "id": "Map595:11,12:0",
            "kind": "door",
            "flagKey": "door_Map595_11_12",
            "targetValue": 44,
            "x": 11,
            "y": 12
        }
    ],
    "Map596": [
        {
            "id": "Map596:2,1:0",
            "kind": "door",
            "flagKey": "door_Map596_2_1",
            "targetValue": 16,
            "x": 2,
            "y": 1
        }
    ],
    "Map597": [
        {
            "id": "Map597:6,1:0",
            "kind": "door",
            "flagKey": "door_Map597_6_1",
            "targetValue": 16,
            "x": 6,
            "y": 1
        }
    ],
    "Map598": [
        {
            "id": "Map598:6,1:0",
            "kind": "door",
            "flagKey": "door_Map598_6_1",
            "targetValue": 16,
            "x": 6,
            "y": 1
        }
    ],
    "Map599": [
        {
            "id": "Map599:6,5:0",
            "kind": "door",
            "flagKey": "door_Map599_6_5",
            "targetValue": 8,
            "x": 6,
            "y": 5
        }
    ]
};
