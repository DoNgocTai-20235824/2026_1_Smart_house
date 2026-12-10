#ifndef RELAY_H
#define RELAY_H

#include "config.h"

void relay_init();
void relay_pump(bool state);
void relay_fan(bool state);
bool relay_pump_get();
bool relay_fan_get();

#endif
