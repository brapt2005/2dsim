# A Two-Dimensional Crystallisation Toy Simulator 

#### Author:

Vasilios E. Raptis  
  
#### Contact: 

	  vraptis@uoi.gr  
  
**Version**        :   1  

**Release date**   :   December 23rd, 2026  


## 1. Introduction
An interactive browser-based 2D molecular dynamics simulator built with vanilla 
HTML5 Canvas, CSS, and JavaScript. Designed for physics,chemistry, and materials 
science instruction,it lets students explore melting,nucleation, polycrystalline 
grain growth, grain boundaries,impurity doping, phase separation, ordered alloys,
and amorphous glass formation.  

The particles interact via a Lennard-Jones potential. When adding a second atom 
type (B) by sliding the Impurity Fraction control, atom diameters are allowed to 
vary across types while an identical interaction strength (&epsilon;) is shared 
by all same-type pairs (A-A and B-B). It is allowed to adjust cross-interactions 
(A-B pairs) though, giving rise to interesting dynamics like phase separation.  

Apart from this README, the project contains four more files: the HTML code for
the page hosting the simulator, and the one for the user's guide; the .css file 
where most styles are defined; and the .js file containing the JavaScript code 
that does the actual simulations.  

All files should sit in the same folder of your computer or the server hosting 
your website. Then, all you need to run the simulator, is a decent browser.  


## 2. What to Do and How 
###  Features 
- **Real-Time 2D Lennard-Jones Physics:** A simple velocity-rescaling thermostat 
with tunable temperature (*T*), particle count (*N*), well depth (*&epsilon;*), 
and atomic diameter (*&sigma;*<sub>A</sub>).  
- **Binary Mixtures:** Adjustable Type-B impurity fraction, tunable size ratio 
(*&sigma;*<sub>B</sub> / *&sigma;*<sub>A</sub>) based on Lorentz arithmetic mean 
rules (*&sigma;*<sub>AB</sub> =0.5\*(*&sigma;*<sub>A</sub>+*&sigma;*<sub>B</sub>) 
and cross-species affinity tuned via the corresponding potential well (in units 
of the common AA and BB parameter: *&epsilon;*<sub>AB</sub> / *&epsilon;*).  
- **Periodic Boundary Conditions:** Activated at any time by clicking a checkbox 
they allow simulations of pseudoinfinite systems.  
- **One-Click Presets:**  Easy menu with ready-made scenarios for *Pure Crystal*, 
*Doped Lattice*, *Phase Separation*, *Ordered Alloy*, and *Metallic Glass*.  
- **Thermal Protocols:** *Instant Quench*, *Melt*, and controlled linear *Anneal* 
cooling ramps (Slow, Medium, Fast).  
- **Interactive Mouse Tools:** Stir and drag the fluid, pin atoms to create some
fixed seed crystals (gold ring), or remove individual atoms to create vacancies.  
Have fun playing around with them!  
- **Live Diagnostics:**  
  - Local coordination coloring (**Cyan**: \>=6 neighbors bulk crystal; **Green**: 
  4-5 neighbors grain boundary/surface; **Red**: \<4 neighbors fluid).  
  - Real-time phase fraction chart with optional temperature overlay.  
  - Switchable live charts of *V*(*r*) potential well plot and 30-step averaged 
    Radial Distribution Function *g*(*r*) with distance *r* measured in units of 
    *&sigma;*<sub>A</sub>.  
- **CSV Data Export:** One-click download containing both the full thermal/phase 
time series and the final 30-step averaged *g*(*r*) profile.  

### How to Use the Simulator
No build tools, servers, or external dependencies are required:  

1. Clone or download this repository.  
2. Make sure to have `2dsim.html`, `2dhelp.html`, `2dsim.css`, and `2dsim.js` in 
the same folder.  
3. Open `2dsim.html` in any modern web browser.  

Click **Help & User Guide** in the top bar of the simulation page for detailed 
classroom instructions and explanations of all controls.  

## 3. Output Explained 
### Visual Output
- **Simulation Canvas:** Displays particle positions, species rings (white inner 
ring for Type B impurity), pinned seed atoms (gold outer ring), and dashed cyan 
borders when **Periodic Boundaries** are active.  
- **Phase & Temperature Plot:** Displays the \% fractions of Bulk Crystal, Grain 
Boundary, and Fluid particles with time alongside a dashed white curve of target 
temperature *T*(*t*).  
- **Potential / RDF Plot:** Toggles displays of the interatomic pair potentials 
*V*<sub>AA</sub>(*r*) and *V*<sub>AB</sub>(*r*) (including a *k*<sub>B</sub>*T* 
reference line) and the 30-step time-averaged Radial Distribution Function.  

### CSV Export Format
Clicking **Export CSV** downloads file `2dsim_N<particles>_T<temp>.csv`, which
contains two side-by-side tables. Open it with any text editor and you will see 
something like the following in it: 

        Step,Time,Target_T,Measured_T,Bulk_Crystal_Pct,Grain_Boundary_Pct,Fluid_Pct,,r_px,r_over_sigma,g_r
        4,0.16,1.500,0.552,0.00,0.00,100.00,,0.60,0.0375,0.0000
        8,0.32,1.500,0.826,0.00,0.00,100.00,,1.80,0.1125,0.0000
        12,0.48,1.500,1.036,0.00,0.00,100.00,,3.00,0.1875,0.0000
        ... 

(The exact values will vary with simulation details defined through the controls 
in the HTML page.)  

The meaning of the columns therein is explained below: 

        Columns A-G         : Full run history sampled every 4 integration steps since the last Reset or Clear Graph.
        ---                 
        Step                : Step number (in multiples of 4)
        Time                : Time (in multiples of a default 0.04 time step) 
        Target_T            : Target temperature in k_B T units 
        Measured_T          : Instantaneous temperature based on kinetic energy of atoms 
        Bulk_Crystal_Pct    : % fraction of bulk crystal atoms 
        Grain_Boundary_Pct  : % fraction of boundary atoms 
        Fluid_Pct           : % fraction of fluid atoms 
        
        Column H            : Blank column to separate tables 
        
        Columns I-K         : Final 30-step averaged Radial Distribution Function across 60 bins up to 4.5*sigma_A.
        ---                 
        r_px                : Radial distance measured in bins 
        r_over_sigma        : Radial distance in units of sigma_A 
        g_r                 : Radial Distribution Function, g(r) 

## 4. A glance at the program's internals  
As with every Molecular Dynamics simulation, the calculation runs in a loop over 
a set of well-defined operations wrapped as a function `update`, followed by the
auxiliary functions that draw the simulation canvas and the live plots.  

Thus, with each step, forces are calculated using a 12-6 Lennard-Jones truncated 
at 2.5 times the interacting pair diameter (&sigma;). Also, pair distances are 
compared with a cutoff of 1.25 \* sigma to increase a neighbour counter; this is 
to help classify atoms as 'bulk crystal', 'grain boundary', or 'fluid', later.  

Then, velocities are calculated for all the atoms that haven't been fixed by the 
user, and their contributions to the kinetic energy are added (unit masses are 
assumed for all atoms). Positions are updated accordingly, and wrapped around if
periodic boundary conditions are enabled. Instantaneous temperature, in k_B\*T, 
is calculated by dividing kinetic energy by the number of non-pinned atoms.  

Finally, other quantities of interest are computed, such as fractions of atoms 
in each of the 'crystal', 'grain boundary', or 'fluid' category, depending on the
numbers of above determined instantaneous number of neighbours. These fractions 
are descriptors of crystallisation when temperature is set to near-zero values, 
since atoms will tend to crystallise in an arrangement of six-coordinated sites, 
when diameters all equal.  

Some quantities are hard-coded such as the length of the sample used to compute 
a running average of the radial distribution function, which is set to 30. These 
and other hard-coded parameters are easy to find and modify. A future version of 
the code will include options for these fixed values, a start/pause/stop button, 
and possibly a trajectory output file.  

## 5. How to cite 
Please cite as follows: 

Vasilios Raptis (2026), 
A Two-Dimensional Crystallisation Toy Simulator, 
https://github.com/brapt2005/2dsim (accessed on: ... \<insert date\> ...)

## 6. Legal stuff, etc.
This program implements a toy simulator of crystallisation and melting dynamics 
in two dimensions. It is freely distributed under the MIT license.  

### License

Copyright (c) 2026 Vasilios E. Raptis <vraptis@uoi.gr>  

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

