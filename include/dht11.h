#ifndef DHT11_H
#define DHT11_H

#include "config.h"

void dht11_init();
void dht11_read(float *temp, float *humi);

#endif
