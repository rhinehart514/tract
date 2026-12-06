<?php
// What ships in a kit.

const SENSOR_COUNT = 8;
// The sensors keep recording with no network: they sync when wifi comes back.
const OFFLINE_MODE = true;

function kit_contents(): array
{
    return ['sensors' => SENSOR_COUNT, 'offline' => OFFLINE_MODE, 'price_cents' => 29500];
}
