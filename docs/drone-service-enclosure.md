# Penrose BloodlinkMw — serviceable engineering visualization

## Visual model audit and revisions
- Continuous octagonal bay roof and bottom closure, overlapping seams, roof/base gaskets and lift-off roof fasteners; roof-mounted navigation hardware moves with the roof. The radio, receiver and power boards stay below the roof.
- Six separately modeled aluminium hollow arm extrusions, covered raceways, ESC side/end/floor panels, removable heat-transfer lids, external fins, motor terminal shrouds and endpoint-owned protective harness sleeves. Each phase, power and command/return path remains inspectable. Cable connections have schematic ports, not verified electrical pinouts.
- Individually editable roof, battery cassette cover, battery pack, BMS, PDB, motherboard and separately removable IMU daughterboard. The IMU follows its motherboard when the board is moved. Roof equipment, ESC cover and arm lids are additional removable subassemblies.
- Two independent sliding payload drawers with front compression seals, rails and separate hollow layered cargo containers. Lids can only lift after their associated drawer is extended; lids must close before drawers retract. Battery lid can only lift with the avionics roof open.
- Use Service access inside either the Garage or Virtual Flight viewport, including fullscreen. Select individual parts or modules in the Garage inspector; the internal view shows schematically routed wiring without protective sleeves. Close all access points before simulated startup. Virtual Flight checks actual visual closure, not a timer alone.

## Engineering release status
This is a serviceable visual concept, not a production CAD release. Scene units are arbitrary; offsets, enclosure thicknesses and cable routing are provisional. The model is not a sealed-volume CAD solid, and modeled seals, covers, rails, heat sinks and cable sleeves do not establish IP rating, thermal performance, EMC, real load strength or medical payload suitability. The model does not establish a validated wiring harness, aircraft mass/CG, real electrical connector pinouts, actual sensor measurements or real-world flight performance. Motor and battery selection remain provisional.

Before fabrication: select actual component part numbers and datasheets, derive dimensioned parts and assemblies from the engineering/manufacturing geometry, verify tolerances, fasteners, material selection, bend radii and routing clearances, specify current-rated connectors and wiring from a reviewed electrical design, validate ventilation/thermal behavior and enclosure sealing, assess payload retention and compartment temperature performance, verify removable service access and load/flight behavior on prototypes. 

## Assembly inventory
Garage → Export service assembly manifest downloads the current component inventory with stable identifiers, parent assembly, visual material, schematic connection endpoints, protective sleeve references and installed/modified state. The manifest is a handoff for selecting real parts; it deliberately contains no fabricated part numbers or unsupported production dimensions.

Suggested assembly review order: inspect chassis and hollow arms; fit ducts and end glands; mount provisional ESCs and motor mounts; fit the battery cassette, PDB, motherboard/IMU and receiver mounts; verify the harness, thermal interfaces and strain relief; fit the roof; attach the carrier, rails, separate insulated containers and lids; verify closure travel before simulated startup.
