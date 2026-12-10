#include "relay.h"
#include "Arduino.h"

static bool pump_state = false;
static bool fan_state = false;

void relay_init()
{
    pinMode(PIN_PUMP, OUTPUT);
    pinMode(PIN_FAN, OUTPUT);
    digitalWrite(PIN_PUMP, LOW);
    digitalWrite(PIN_FAN, LOW);
}

void relay_pump(bool state)
{
    pump_state = state;
    digitalWrite(PIN_PUMP, state ? HIGH : LOW);
}

void relay_fan(bool state)
{
    fan_state = state;
    digitalWrite(PIN_FAN, state ? HIGH : LOW);
}

bool relay_pump_get()
{
    return pump_state;
}

bool relay_fan_get()
{
    return fan_state;
}
