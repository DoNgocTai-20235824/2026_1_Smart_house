#include "soil.h"
#include "Arduino.h"

void soil_init()
{
    pinMode(SOIL_PIN, INPUT);
    analogSetAttenuation(ADC_11db);
}

int soil_read()
{
    return analogRead(SOIL_PIN);
}
