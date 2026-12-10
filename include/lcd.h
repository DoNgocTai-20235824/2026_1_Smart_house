#ifndef LCD_H
#define LCD_H

#include <LiquidCrystal_I2C.h>
#include "config.h"

void lcd_init();
void lcd_update(float temp, float humi, int soil, bool net_connected);
void lcd_clear();

#endif
