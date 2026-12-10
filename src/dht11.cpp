#include "dht11.h"
#include "DHT.h"

#define DHTTYPE DHT11

DHT dht(DHT11_PIN, DHTTYPE);

void dht11_init()
{
    dht.begin();
}

void dht11_read(float *temp, float *humi)
{
    *temp = dht.readTemperature();
    *humi = dht.readHumidity();
}
